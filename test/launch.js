// Opens the calculator through open_app, times it, and sends one Claude-format request through Chromium's network stack.
import fs from 'node:fs'; import os from 'node:os'; import path from 'node:path'; import http from 'node:http';
import { app } from 'electron';
app.setPath('userData', fs.mkdtempSync(path.join(os.tmpdir(), 'gk-launch-')));
process.env.GLIDEKEY_TEST = '1';
setTimeout(() => { console.log('FAIL timeout'); app.exit(1); }, 40000);
(async () => {
  const g = await (await import('../src/main/main.js')).start();
  const native = await import('../src/main/native.js'), { AnthropicSession } = await import('../src/main/providers/anthropic.js');
  await g.agent.o.prepare(); g.agent.ctl = new AbortController();
  await new Promise(r => setTimeout(r, 4000)); // the list of apps
  for (const name of process.env.APPS?.split(',') ?? ['Rekenmachine']) {
    let t = Date.now(); const text = await g.tools.open_app({ name }); const a = Date.now() - t;
    await g.computer.screenshot(); console.log(name, '|', text, a, 'ms, with screenshot', Date.now() - t, 'ms, front:', native.processName(native.foreground()));
  }
  for (const [n, s] of [['first', false], ['quiet', undefined], ['quiet', undefined]]) { const t = Date.now(); await g.computer.screenshot(undefined, s); console.log('screenshot', n, Date.now() - t, 'ms'); }
  let sockets = 0, seen;
  const ev = [{ type: 'message_start', message: { id: 'm', type: 'message', role: 'assistant', model: 'x', content: [], stop_reason: null, usage: { input_tokens: 1, output_tokens: 1 } } }, { type: 'content_block_start', index: 0, content_block: { type: 'text', text: '' } }, { type: 'content_block_delta', index: 0, delta: { type: 'text_delta', text: 'Klaar' } }, { type: 'content_block_stop', index: 0 }, { type: 'message_delta', delta: { stop_reason: 'end_turn' }, usage: { output_tokens: 1 } }, { type: 'message_stop' }];
  const srv = http.createServer((q, r) => { q.resume().on('end', () => { seen = q.headers; r.writeHead(200, { 'content-type': 'text/event-stream' }); ev.forEach(e => r.write(`event: ${e.type}\ndata: ${JSON.stringify(e)}\n\n`)); r.end(); }); }).on('connection', () => sockets++);
  srv.keepAliveTimeout = 60000; await new Promise(r => srv.listen(0, '127.0.0.1', r));
  const c = new AnthropicSession({ key: 'k', model: 'claude-haiku-5-5', effort: 'low', system: 's', baseURL: `http://127.0.0.1:${srv.address().port}` });
  for (let i = 0; i < 2; i++) { c.addUser('x'); console.log('claude format:', (await c.step()).text, seen.authorization === 'Bearer k'); await new Promise(r => setTimeout(r, 5000)); }
  console.log('connections used for 2 requests 5 s apart:', sockets);
  app.exit(0);
})().catch(e => { console.log('FAIL', e.stack); app.exit(1); });
