import Anthropic from '@anthropic-ai/sdk';
import { COMPUTER, EXTRA } from './tools.js';
import { ApiError, net } from './http.js';

const image = b64 => ({ type: 'image', source: { type: 'base64', media_type: 'image/jpeg', data: b64 } });
const custom = t => ({ name: t.name, description: t.description, input_schema: t.parameters });

/**
 * The history is append-only on purpose: Claude ties its thinking blocks to the exact conversation
 * before them, so editing or trimming old turns would make the API reject the request.
 */
export class AnthropicSession {
  constructor({ key, model, effort, system, baseURL }) {
    // Always explicit: an ANTHROPIC_BASE_URL in the environment must never redirect someone's key.
    this.client = new Anthropic({ apiKey: key, baseURL: baseURL ?? 'https://api.anthropic.com', fetch: (...a) => net.fetch(...a) });
    this.model = model;
    this.effort = effort;
    this.system = system;
    this.messages = [];
    const current = /(fable|mythos)-5-[12]|(opus|sonnet)-5-[56]/.test(model);
    // Optional extras; each one is switched off if a model turns out not to accept it.
    this.use = { toolset: true, effort: !/-4-5|-3-/.test(model), updates: current, fallbacks: current && !/mythos/.test(model) };
  }

  addUser(text, img) {
    this.messages.push({ role: 'user', content: [{ type: 'text', text }, ...(img ? [image(img)] : [])] });
  }

  addResults(calls, results, { text, img } = {}) {
    const content = calls.map((c, i) => ({
      type: 'tool_result', tool_use_id: c.id,
      ...(c.toolset && { toolset_name: c.toolset }),
      ...(results[i].isError && { is_error: true }),
      // Error results may only carry text.
      content: [{ type: 'text', text: results[i].text || 'OK' }, ...(results[i].isError ? [] : results[i].images ?? []).map(image)],
    }));
    if (img) {
      const last = content.at(-1);
      if (last.is_error) content.push({ type: 'text', text: 'Current screen:' }, image(img));
      else last.content.push(image(img));
    }
    if (text) content.push({ type: 'text', text });
    this.messages.push({ role: 'user', content });
  }

  request() {
    const { toolset, effort, updates, fallbacks } = this.use;
    const betas = [...(updates ? ['thinking-display-updates-2026-08-18'] : []), ...(fallbacks ? ['server-side-fallback-2026-07-01'] : [])];
    return {
      model: this.model, max_tokens: 16000, system: this.system, messages: this.messages,
      tools: [toolset ? { type: 'computer_toolset_20260801' } : custom(COMPUTER), ...EXTRA.map(custom)],
      cache_control: { type: 'ephemeral' },
      ...(effort && { output_config: { effort: this.effort } }),
      ...(updates && { thinking: { type: 'adaptive', display: 'updates' } }),
      ...(fallbacks && { fallbacks: 'default' }),
      ...(betas.length && { betas }),
    };
  }

  degrade(message) {
    const off = (name, re) => this.use[name] && re.test(message) && ((this.use[name] = false), true);
    return off('fallbacks', /fallback/i) || off('updates', /thinking|display/i) || off('effort', /effort|output_config/i) ||
      (this.messages.every(m => m.role === 'user') && off('toolset', /tool types?|computer_toolset/i));
  }

  async step({ signal, onText } = {}) {
    let msg;
    for (;;) {
      try {
        const stream = this.client.beta.messages.stream(this.request(), { signal });
        if (onText) stream.on('text', (_, all) => onText(all));
        msg = await stream.finalMessage();
        break;
      } catch (e) {
        if (signal?.aborted) throw e;
        if (e instanceof Anthropic.BadRequestError && this.degrade(e.message)) continue;
        if (e instanceof Anthropic.APIError) throw new ApiError(e.status ?? 0, e.error?.error?.message ?? e.message);
        throw e;
      }
    }
    const u = msg.usage;
    const usage = { input: u.input_tokens + (u.cache_read_input_tokens ?? 0) + (u.cache_creation_input_tokens ?? 0), output: u.output_tokens };
    if (msg.stop_reason === 'refusal') throw new ApiError(0, msg.stop_details?.explanation || 'Claude declined this request.');
    if (msg.stop_reason === 'max_tokens') throw new ApiError(0, 'The answer was cut off (max_tokens).');
    this.messages.push({ role: 'assistant', content: msg.content });
    const text = msg.content.map(b => (b.type === 'text' ? b.text : b.type === 'thinking' ? b.thinking : '')).filter(Boolean).join('\n');
    const calls = msg.content.filter(b => b.type === 'tool_use').map(b => ({ id: b.id, name: b.name, toolset: b.toolset_name, input: b.input }));
    return { text, calls, usage };
  }

  async models() {
    const out = [];
    for await (const m of this.client.models.list()) out.push(m.id);
    return out;
  }
}
