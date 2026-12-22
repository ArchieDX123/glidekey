import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import { fitImage, toImagePoint, toScreenPoint, findApp } from '../src/main/geometry.js';
import { AnthropicSession } from '../src/main/providers/anthropic.js';
import { ResponsesSession, ChatSession } from '../src/main/providers/openai.js';
import { provider, modelFor, isSpeedModel } from '../src/main/providers/catalog.js';
import { Agent, urgent } from '../src/main/agent.js';
import { Listener, unfinished } from '../src/main/listener.js';
import { Stopped } from '../src/main/computer.js';
import { strings } from '../src/renderer/i18n.js';

/** Local server that records requests and plays back answers. */
const open = [];
test.afterEach(() => open.splice(0).forEach(s => { s.closeAllConnections(); s.close(); }));
async function server(answers) {
  const seen = [];
  const s = http.createServer((req, res) => {
    let b = ''; req.on('data', d => (b += d)).on('end', () => {
      seen.push({ url: req.url, headers: req.headers, body: b ? JSON.parse(b) : null });
      const a = answers[Math.min(seen.length, answers.length) - 1];
      if (a.sse) { res.writeHead(200, { 'content-type': 'text/event-stream' }); for (const e of a.sse) res.write(`event: ${e.type}\ndata: ${JSON.stringify(e)}\n\n`); return res.end(); }
      res.writeHead(a.status ?? 200, { 'content-type': 'application/json' }); res.end(JSON.stringify(a.json));
    });
  });
  open.push(s);
  await new Promise(r => s.listen(0, '127.0.0.1', r));
  return { seen, url: `http://127.0.0.1:${s.address().port}`, close: () => { s.closeAllConnections(); s.close(); } };
}
const sse = (content, stop_reason) => ({ sse: [
  { type: 'message_start', message: { id: 'm', type: 'message', role: 'assistant', model: 'x', content: [], stop_reason: null, usage: { input_tokens: 10, output_tokens: 1, cache_read_input_tokens: 5 } } },
  ...content.flatMap((b, index) => [
    { type: 'content_block_start', index, content_block: b.type === 'text' ? { type: 'text', text: '' } : { ...b, input: {} } },
    { type: 'content_block_delta', index, delta: b.type === 'text' ? { type: 'text_delta', text: b.text } : { type: 'input_json_delta', partial_json: JSON.stringify(b.input) } },
    { type: 'content_block_stop', index }]),
  { type: 'message_delta', delta: { stop_reason }, usage: { output_tokens: 7 } }, { type: 'message_stop' }] });

test('screenshots fit every model tier and keep their aspect', () => {
  assert.deepEqual(fitImage(1920, 1080), { width: 1456, height: 819 });
  assert.deepEqual(fitImage(1075, 1520), { width: 924, height: 1307 });
  assert.deepEqual(fitImage(800, 600), { width: 800, height: 600 });
});
test('coordinates map to the right monitor, also left of and above the primary one', () => {
  const f = { width: 700, height: 1120, rect: { x: -1200, y: -977, width: 1200, height: 1920 } };
  assert.deepEqual(toScreenPoint(toImagePoint([350, 560], f, false), f), [-600, -17]);
  assert.deepEqual(toScreenPoint(toImagePoint([500, 500], f, true), f), [-600, -17]);
  assert.throws(() => toImagePoint([701, 5], f, false), /outside/);
  assert.throws(() => toImagePoint(['1', 5], f, false));
});
test('app names are matched, and unclear ones are not guessed', () => {
  const apps = ['Google Chrome', 'Uninstall Spotify', 'Spotify', 'Word', 'WordPad', 'Visual Studio Code', 'Rekenmachine', 'Kladblok'].map(name => ({ name, id: name }));
  const f = q => findApp(apps, q)?.name;
  assert.equal(f('chrome'), 'Google Chrome'); assert.equal(f('spotify'), 'Spotify'); assert.equal(f('word'), 'Word');
  assert.equal(f('Visual Studio'), 'Visual Studio Code'); assert.equal(f('kladblok.'), 'Kladblok'); assert.equal(f('klad'), undefined); assert.equal(f(''), undefined);
});
test('misheard app names are found when they are clear', () => {
  const apps = ['Spotify', 'Word', 'WordPad', 'Outlook', 'Teams'].map(name => ({ name, id: name }));
  assert.equal(findApp(apps, 'spottifi')?.name, 'Spotify'); assert.equal(findApp(apps, 'out look')?.name, 'Outlook'); assert.equal(findApp(apps, 'wolk'), null);
});
test('speed picks the model', () => {
  const p = provider('anthropic');
  assert.equal(modelFor(p, 'fastest'), 'claude-haiku-5-5'); assert.equal(modelFor(p, 'thorough'), 'claude-opus-5-6');
  assert.equal(modelFor(provider('xai'), 'fastest'), ''); assert.ok(isSpeedModel(p, 'claude-sonnet-5-6')); assert.ok(!isSpeedModel(p, 'claude-opus-5-5'));
});
test('Chat Completions: asks for little thinking, and drops it when refused', async () => {
  const ok = { json: { choices: [{ message: { role: 'assistant', content: 'ok' } }] } };
  const s = await server([{ status: 400, json: { error: { message: 'reasoning_effort is not supported' } } }, ok]);
  const c = new ChatSession({ key: 'k', model: 'gemini-helium', effort: 'low', system: '', baseURL: s.url + '/googleapis.com' }); c.addUser('x');
  assert.equal((await c.step()).text, 'ok');
  assert.equal(s.seen[0].body.reasoning_effort, 'minimal'); assert.ok(!('reasoning_effort' in s.seen[1].body));
  const d = new ChatSession({ key: 'k', model: 'm', effort: 'low', system: '', baseURL: s.url }); d.addUser('x'); await d.step();
  assert.ok(!('reasoning_effort' in s.seen[2].body)); s.close();
});
test('both languages have the same texts', () => assert.deepEqual(Object.keys(strings.nl).sort(), Object.keys(strings.en).sort()));

test('Claude: toolset, results, caching, and dropping an unsupported extra', async () => {
  const s = await server([
    { status: 400, json: { type: 'error', error: { type: 'invalid_request_error', message: 'fallbacks: not supported' } } },
    sse([{ type: 'text', text: 'Klik.' }, { type: 'tool_use', id: 't1', name: 'left_click', toolset_name: 'computer', input: { coordinate: [5, 6] } }, { type: 'tool_use', id: 't2', name: 'draw', input: { shapes: [] } }], 'tool_use'),
    sse([{ type: 'text', text: 'Klaar' }], 'end_turn')]);
  const c = new AnthropicSession({ key: 'k', model: 'claude-opus-5-6', effort: 'low', system: 'sys', baseURL: s.url });
  c.addUser('hoi', 'QUJD');
  const r = await c.step();
  assert.equal(r.text, 'Klik.');
  assert.deepEqual(r.calls.map(x => [x.id, x.name, x.toolset]), [['t1', 'left_click', 'computer'], ['t2', 'draw', undefined]]);
  assert.equal(r.usage.input, 15);
  c.addResults(r.calls, [{ text: 'OK' }, { text: 'fout', isError: true }], { img: 'REVG', text: 'extra' });
  assert.equal((await c.step()).calls.length, 0);
  const [first, second, third] = s.seen.map(x => x.body);
  assert.equal(first.fallbacks, 'default'); assert.equal(second.fallbacks, undefined);
  assert.equal(s.seen[0].headers.authorization, 'Bearer k');
  assert.equal(second.tools[0].type, 'computer_toolset_20260801');
  assert.equal(second.output_config.effort, 'low');
  assert.equal(second.messages[0].content[0].type, 'text');
  const res = third.messages[2].content;
  assert.equal(res[0].toolset_name, 'computer'); assert.equal(res[1].toolset_name, undefined); assert.equal(res[1].is_error, true);
  assert.deepEqual(res.map(x => x.type), ['tool_result', 'tool_result', 'text', 'image', 'text']);
  s.close();
});
test('OpenAI Responses: history, images in results, no storage', async () => {
  const s = await server([
    { json: { status: 'completed', output: [{ type: 'reasoning', id: 'r', encrypted_content: 'zz', summary: [] }, { type: 'function_call', call_id: 'c1', name: 'computer', arguments: '{"actions":[{"action":"wait"}]}' }], usage: { input_tokens: 3, output_tokens: 4 } } },
    { json: { status: 'completed', output: [{ type: 'message', role: 'assistant', content: [{ type: 'output_text', text: 'Done' }] }] } }]);
  const c = new ResponsesSession({ key: 'k', model: 'gpt', effort: 'low', system: 'sys', baseURL: s.url + '/v1/' });
  c.addUser('hi', 'QUJD');
  const r = await c.step();
  assert.deepEqual(r.calls, [{ id: 'c1', name: 'computer', input: { actions: [{ action: 'wait' }] } }]);
  c.addResults(r.calls, [{ text: '1. wait: OK' }], { img: 'REVG' });
  assert.equal((await c.step()).text, 'Done');
  const b = s.seen[1].body;
  assert.equal(s.seen[1].url, '/v1/responses'); assert.equal(s.seen[1].headers.authorization, 'Bearer k'); assert.equal(b.store, false);
  assert.deepEqual(b.input.map(i => i.type ?? i.role), ['user', 'reasoning', 'function_call', 'function_call_output']);
  assert.equal(b.input[3].output[1].image_url, 'data:image/jpeg;base64,REVG');
  s.close();
});
test('Chat Completions: signatures survive, bad JSON is reported, old screenshots go', async () => {
  const s = await server([{ json: { choices: [{ message: { role: 'assistant', content: null, refusal: null, tool_calls: [{ id: 'a', type: 'function', extra_content: { google: { thought_signature: 'S' } }, function: { name: 'computer', arguments: '{oops' } }] } }] } }, { json: { choices: [{ message: { role: 'assistant', content: '<think>x</think>Klaar' } }] } }]);
  const c = new ChatSession({ key: '', model: 'm', system: 'sys', baseURL: s.url });
  c.addUser('hi', 'QUJD');
  const r = await c.step();
  assert.equal(r.calls[0].badJson, true);
  c.addResults(r.calls, [{ text: 'x', isError: true }], { img: 'REVG' });
  assert.equal((await c.step()).text, 'Klaar');
  const m = s.seen[1].body.messages;
  assert.deepEqual(m.map(x => x.role), ['system', 'user', 'assistant', 'tool', 'user']);
  assert.equal(m[2].tool_calls[0].extra_content.google.thought_signature, 'S'); assert.ok(!('refusal' in m[2]));
  for (let i = 0; i < 12; i++) c.addUser('n' + i, 'QQ==');
  assert.ok(c.items.filter(x => Array.isArray(x.content)).length < 12);
  s.close();
});
test('API errors are readable and a wrong key is not retried', async () => {
  const s = await server([{ status: 401, json: { error: { message: 'Bad key' } } }]);
  const c = new ChatSession({ key: 'k', model: 'm', system: '', baseURL: s.url }); c.addUser('x');
  await assert.rejects(c.step(), /Bad key/); assert.equal(s.seen.length, 1); s.close();
});

// ---------- agent loop with a scripted model ----------
function rig(script, over = {}) {
  const log = { ran: [], results: [], users: [], events: [] };
  const computer = { begin() {}, check() { if (agent.signal.aborted) throw new Stopped(agent.signal.reason); }, screenshot: async () => 'IMG', yieldToPerson: async () => false,
    run: async (n, a) => { computer.check(); log.ran.push(n); await over.onRun?.(n, a, agent); computer.check(); return { text: 'OK', ...(n === 'screenshot' && { image: 'S' }) }; } };
  let i = 0;
  const agent = new Agent({ computer, emit: e => log.events.push(e), prepare: async () => {}, strict: () => !!over.strict, stepLimit: () => over.limit ?? 50,
    confirm: over.confirm ?? (async () => true), continueAfter: async () => false, isComposing: () => false, tools: { draw: async () => 'Drawn' },
    makeSession: () => ({ addUser: t => log.users.push(t), addResults: (c, r, x) => { assert.equal(c.length, r.length); log.results.push({ r, x }); },
      step: async ({ signal }) => { await over.onStep?.(i, agent, signal); if (signal.aborted) throw new Error('aborted'); return { usage: { input: 1, output: 1 }, text: '', calls: [], ...script[Math.min(i++, script.length - 1)] }; } }) });
  return { agent, log };
}
const act = (...actions) => ({ calls: [{ id: '1', name: 'computer', input: { actions: actions.map(action => ({ action })) } }] });

test('agent: runs a batch, sends one screenshot, finishes', async () => {
  const { agent, log } = rig([act('left_click', 'type', 'screenshot'), { text: 'Klaar' }]);
  assert.deepEqual(await agent.instruct('x'), { status: 'done', text: 'Klaar' });
  assert.deepEqual(log.ran, ['left_click', 'type', 'screenshot']);
  assert.equal(log.results[0].r[0].images.length, 0); assert.equal(log.results[0].x.img, 'S'); // the model's own last screenshot is reused
});
test('agent: stop halts the rest of a batch and keeps the history valid', async () => {
  const { agent, log } = rig([act('left_click', 'type')], { onRun: (n, a, ag) => ag.stop() });
  assert.equal((await agent.instruct('x')).status, 'stopped');
  assert.deepEqual(log.ran, ['left_click']); assert.equal(log.results[0].r[0].isError, true); assert.equal(agent.running, false);
});
test('agent: steering during an action is delivered with the results', async () => {
  let once = true;
  const { agent, log } = rig([act('left_click', 'type'), { text: 'ok' }], { onRun: (n, a, ag) => { if (once) { once = false; ag.instruct('nee, links'); } } });
  assert.equal((await agent.instruct('x')).status, 'done');
  assert.deepEqual(log.ran, ['left_click']); assert.match(log.results[0].x.text, /nee, links/);
});
test('agent: steering while the model thinks restarts the request', async () => {
  let once = true;
  const { agent, log } = rig([{ text: 'ok' }], { onStep: (i, ag) => { if (once) { once = false; ag.instruct('anders'); } } });
  assert.equal((await agent.instruct('x')).status, 'done'); assert.equal(log.users.length, 2); assert.match(log.users[1], /anders/);
});
test('agent: strict mode asks first, and a no stops everything after it', async () => {
  const { agent, log } = rig([{ calls: [{ id: '1', name: 'left_click', toolset: 'computer', input: {} }, { id: '2', name: 'type', toolset: 'computer', input: { text: 'a' } }] }, { text: 'ok' }], { strict: true, confirm: async () => false });
  await agent.instruct('x'); assert.deepEqual(log.ran, []); assert.ok(log.results[0].r.every(r => r.isError));
});
test('agent: the round limit pauses the task', async () => {
  const { agent, log } = rig([act('left_click')], { limit: 3 });
  assert.equal((await agent.instruct('x')).status, 'stopped'); assert.equal(log.ran.length, 3);
});
test('agent: drawing alone does not cost a new screenshot', async () => {
  const { agent, log } = rig([{ calls: [{ id: '1', name: 'draw', input: {} }] }, { text: 'ok' }]);
  await agent.instruct('x'); assert.equal(log.results[0].x.img, undefined);
});
test('agent: talk in the room does not throw away the work, but "nee" does', async () => {
  let n = 0;
  const { agent, log } = rig([act('left_click'), { text: 'ok' }, { text: 'ok' }], { onStep: (i, ag) => { if (++n === 2) ag.instruct('heb jij de sleutels gezien', { spoken: true }); } });
  assert.equal((await agent.instruct('x')).status, 'done');
  assert.equal(log.ran.length, 1); assert.match(log.users.at(-1), /ignore it if it was not meant for you.*sleutels/);
  assert.ok(urgent('Nee, die andere.') && urgent('stop maar') && urgent('wait')); assert.ok(!urgent('en dan nog een kop koffie') && !urgent('notities openen'));
});
test('agent: the rest of a sentence joins the first part', async () => {
  let once = true;
  const { agent, log } = rig([{ text: 'ok' }], { onStep: (i, ag) => { if (once) { once = false; ag.instruct('naar Sanne', { spoken: true }); } } });
  await agent.instruct('stuur een mail', { spoken: true });
  assert.equal(log.users.length, 2); assert.match(log.users[1], /take this together.*naar Sanne/);
});
test('agent: something not meant for it is ignored', async () => {
  const { agent } = rig([{ text: 'NOT_FOR_ME' }]);
  assert.equal((await agent.instruct('gezellig he', { spoken: true })).status, 'ignored');
});
test('listener: waits longer after an open sentence, and drops people far away', async () => {
  assert.ok(unfinished('Open Word en') && unfinished('Ga naar de.') && unfinished('Even kijken,') && !unfinished('Open Word.'));
  const block = v => new Float32Array(512).fill(v), out = [];
  const play = async (l, v, n) => { for (let i = 0; i < n; i++) { await l.push(block(v)); await l.busy; } };
  let text = 'Open Word en';
  const l = new Listener({ probability: async b => (Math.abs(b[0]) > 0.001 ? 0.9 : 0.01), transcribe: async () => text, onText: t => out.push(t) });
  await play(l, 0.1, 30); await play(l, 0, 40); assert.deepEqual(out, []);
  text = 'Open Word en typ hallo.'; await play(l, 0.1, 30); await play(l, 0, 40); assert.deepEqual(out, ['Open Word en typ hallo.']);
  await play(l, 0.015, 60); await play(l, 0, 80); assert.equal(out.length, 1);
});
