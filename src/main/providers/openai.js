import { COMPUTER, EXTRA } from './tools.js';
import { api, ApiError } from './http.js';

const TOOLS = [COMPUTER, ...EXTRA];
const dataUrl = b64 => `data:image/jpeg;base64,${b64}`;
function parseCall(id, name, raw) {
  try { return { id, name, input: JSON.parse(raw || '{}') }; }
  catch { return { id, name, input: {}, badJson: true }; }
}

class Base {
  constructor(o) { Object.assign(this, o); this.items = []; this.baseURL = o.baseURL.replace(/\/+$/, ''); }
  async models() {
    const r = await api(`${this.baseURL}/models`, { key: this.key });
    let list = r.data ?? r.models ?? r;
    if (this.baseURL.includes('openrouter.ai'))
      list = list.filter(m => m.architecture?.input_modalities?.includes('image') && m.supported_parameters?.includes('tools'));
    return list.map(m => String(m.id ?? m.name).replace(/^models\//, '')).sort();
  }
}

/** OpenAI Responses API. Stateless: nothing is stored at OpenAI, reasoning travels encrypted in the history. */
export class ResponsesSession extends Base {
  use = { effort: true, original: true };
  image(b64) { return { type: 'input_image', image_url: dataUrl(b64), detail: this.use.original ? 'original' : 'high' }; }
  addUser(text, img) {
    this.items.push({ role: 'user', content: [{ type: 'input_text', text }, ...(img ? [this.image(img)] : [])] });
  }
  addResults(calls, results, { text, img } = {}) {
    calls.forEach((c, i) => {
      const images = [...(results[i].images ?? []), ...(img && i === calls.length - 1 ? [img] : [])];
      const t = (results[i].isError ? 'Error: ' : '') + (results[i].text || 'OK');
      this.items.push({ type: 'function_call_output', call_id: c.id,
        output: images.length ? [{ type: 'input_text', text: t }, ...images.map(b => this.image(b))] : t });
    });
    if (text) this.addUser(text);
  }
  async step({ signal } = {}) {
    let r;
    for (;;) {
      try {
        r = await api(`${this.baseURL}/responses`, { key: this.key, signal, body: {
          model: this.model, instructions: this.system, input: this.items, store: false,
          tools: TOOLS.map(t => ({ type: 'function', name: t.name, description: t.description, parameters: t.parameters, strict: false })),
          ...(this.use.effort && { reasoning: { effort: this.effort }, include: ['reasoning.encrypted_content'] }),
        } });
        break;
      } catch (e) {
        if (e.status !== 400) throw e;
        if (this.use.effort && /reasoning|effort|encrypted/i.test(e.message)) this.use.effort = false;
        else if (this.use.original && /detail|original/i.test(e.message)) {
          this.use.original = false;
          for (const it of this.items) for (const c of [it.content, it.output].filter(Array.isArray).flat()) if (c.detail) c.detail = 'high';
        } else throw e;
      }
    }
    if (r.status === 'failed' || r.status === 'incomplete')
      throw new ApiError(0, r.error?.message ?? `Incomplete answer (${r.incomplete_details?.reason ?? 'unknown'})`);
    this.items.push(...r.output);
    const text = r.output.filter(o => o.type === 'message').flatMap(o => o.content).map(c => c.text ?? c.refusal ?? '').join('');
    const calls = r.output.filter(o => o.type === 'function_call').map(o => parseCall(o.call_id, o.name, o.arguments));
    return { text, calls, usage: { input: r.usage?.input_tokens ?? 0, output: r.usage?.output_tokens ?? 0 } };
  }
}

/** Chat Completions: the format nearly every other provider and local server speaks. */
export class ChatSession extends Base {
  /** How to ask for little thinking differs per provider; unknown ones are left alone. */
  thinking() {
    if (this.noEffort || !this.effort) return {};
    if (/openrouter\.ai/.test(this.baseURL)) return { reasoning: { effort: this.effort } };
    if (/googleapis\.com/.test(this.baseURL)) return { reasoning_effort: this.effort === 'low' && this.model === 'gemini-helium' ? 'minimal' : this.effort };
    if (/api\.x\.ai|groq\.com|mistral\.ai|cerebras\.ai/.test(this.baseURL)) return { reasoning_effort: this.effort };
    return {};
  }
  addUser(text, img) {
    this.items.push({ role: 'user', content: img ? [{ type: 'text', text }, { type: 'image_url', image_url: { url: dataUrl(img) } }] : text });
    this.prune();
  }
  addResults(calls, results, { text, img } = {}) {
    calls.forEach((c, i) => this.items.push({ role: 'tool', tool_call_id: c.id, content: (results[i].isError ? 'Error: ' : '') + (results[i].text || 'OK') }));
    // Tool messages can only hold text here, so images follow in a user message.
    results.flatMap(r => r.images ?? []).forEach(b => this.addUser('Requested image:', b));
    if (img) this.addUser(text ? `${text}\n\nCurrent screen:` : 'Current screen:', img);
    else if (text) this.addUser(text);
  }
  /** Small contexts fill up fast: once there are 12 screenshots, keep only the newest 4. */
  prune() {
    const withImg = this.items.filter(m => Array.isArray(m.content) && m.content.some(c => c.type === 'image_url'));
    if (withImg.length < 12) return;
    for (const m of withImg.slice(0, -4)) m.content = m.content.filter(c => c.type === 'text').map(c => c.text).join('\n') + ' [old screenshot removed]';
  }
  async step({ signal } = {}) {
    const send = () => api(`${this.baseURL}/chat/completions`, { key: this.key, signal, body: {
      ...this.thinking(),
      model: this.model, messages: [{ role: 'system', content: this.system }, ...this.items],
      tools: TOOLS.map(t => ({ type: 'function', function: { name: t.name, description: t.description, parameters: t.parameters } })),
    } });
    let r;
    try { r = await send(); }
    catch (e) {
      if (![400, 422].includes(e.status) || !/reasoning|effort|thinking/i.test(e.message) || !Object.keys(this.thinking()).length) throw e;
      this.noEffort = true;
      r = await send();
    }
    const choice = r.choices?.[0];
    if (!choice?.message) throw new ApiError(0, r.error?.message ?? 'Empty answer from the model');
    if (choice.finish_reason === 'length') throw new ApiError(0, 'The answer was cut off (context or token limit).');
    // Hand the message back as received (some providers need their signatures), minus fields others reject.
    const msg = { ...choice.message };
    for (const k of ['refusal', 'annotations', 'audio', 'function_call']) delete msg[k];
    if (/groq|mistral|cerebras/.test(this.baseURL)) { delete msg.reasoning; delete msg.reasoning_content; }
    if (!msg.tool_calls?.length) delete msg.tool_calls;
    this.items.push(msg);
    const text = typeof msg.content === 'string' ? msg.content : (msg.content ?? []).map(c => c.text ?? '').join('');
    const calls = (msg.tool_calls ?? []).map(c => parseCall(c.id, c.function.name, c.function.arguments));
    return { text: text.replace(/<think>[\s\S]*?<\/think>/g, '').trim(), calls, usage: { input: r.usage?.prompt_tokens ?? 0, output: r.usage?.completion_tokens ?? 0 } };
  }
}
