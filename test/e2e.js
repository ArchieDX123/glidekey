// Drives the real app with a scripted model against a separate window. Takes over the mouse for a few seconds.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import http from 'node:http';
import { spawn } from 'node:child_process';
import { app, screen } from 'electron';

const OUT = process.env.OUT ?? fs.mkdtempSync(path.join(os.tmpdir(), 'glidekey-'));
fs.mkdirSync(OUT, { recursive: true });
app.setPath('userData', path.join(OUT, 'data'));
process.env.GLIDEKEY_TEST = '1'; process.env.GLIDEKEY_CAPTURABLE = '1';
const wait = ms => new Promise(r => setTimeout(r, ms));
const results = [];
const ok = (name, pass, extra = '') => { results.push(pass); console.log(pass ? 'ok  ' : 'FAIL', name, pass ? '' : extra); };
const snap = async (w, f) => { if (!w.isDestroyed()) fs.writeFileSync(path.join(OUT, f), (await w.webContents.capturePage()).toPNG()); };
setTimeout(() => { console.log('FAIL timeout'); app.exit(1); }, 55000);

(async () => {
  const { start } = await import('../src/main/main.js');
  const g = await start();
  const log = (...a) => process.env.VERBOSE && console.log(new Date().toISOString().slice(17, 23), ...a);
  app.on('child-process-gone', (_, d) => { log('GONE', JSON.stringify(d)); if (d.type === 'GPU') results.push(false); });
  const emit = g.agent.o.emit; g.agent.o.emit = e => { log(JSON.stringify(e).slice(0, 150)); emit(e); };
  const d = screen.getAllDisplays().sort((a, b) => a.bounds.x - b.bounds.x).at(process.env.SCREEN_NR ?? 0);
  const target = spawn(process.execPath, ['test/target.js'], { env: { ...process.env, TARGET_PORT: 45871, TARGET_DATA: path.join(OUT, 'target') }, stdio: 'ignore' });
  const look = () => fetch('http://127.0.0.1:45871').then(r => r.json());
  for (let i = 0; i < 60; i++) { try { await look(); break; } catch { await wait(200); } }
  await wait(400);
  // Hard limit: this test may only ever touch its own window, whatever else is on the screen.
  const native = await import('../src/main/native.js');
  const own = h => native.pidOf(h) === target.pid;
  g.computer.forbid = h => { if (!own(h)) throw new Error('TEST GUARD: not the test window'); };
  const mid = ((p) => (native.isMac ? p : screen.dipToScreenPoint(p)))({ x: d.bounds.x + 200, y: d.bounds.y + 330 });
  if (!own(native.windowAt(mid.x, mid.y))) {
    console.log('FAIL the test window is not in front; nothing was clicked. In front:', native.processName(native.windowAt(mid.x, mid.y)), JSON.stringify(await look()));
    target.kill(); return app.exit(1);
  }

  const bodies = [], times = [];
  let takeovers = 0;
  const call = (name, args, id = 'c' + bodies.length) => ({ role: 'assistant', content: null, tool_calls: [{ id, type: 'function', function: { name, arguments: JSON.stringify(args) } }] });
  const TEXT = 'Héllo wereld €5 {ok} 😀';
  let P; // css px in the target -> screenshot px
  const script = [
    () => call('switch_display', { display: screen.getAllDisplays().findIndex(x => x.id === d.id) + 1 }),
    () => { const f = g.computer.frame; P = (x, y) => [Math.round(x / d.bounds.width * f.width), Math.round(y / d.bounds.height * f.height)];
      return call('computer', { actions: [{ action: 'left_click', coordinate: P(200, 330) }, { action: 'type', text: 'weg' }, { action: 'key', text: native.isMac ? 'cmd+a' : 'ctrl+a' }, { action: 'type', text: TEXT }, { action: 'left_click', coordinate: P(150, 455) }, { action: 'left_click_drag', start_coordinate: P(100, 600), coordinate: P(400, 680) }] }); },
    () => call('computer', { actions: [{ action: 'scroll', coordinate: P(500, 650), scroll_direction: 'down', scroll_amount: 3 }, { action: 'scroll', coordinate: P(500, 650), scroll_direction: 'up', scroll_amount: 10 }, { action: 'zoom', region: [...P(40, 280), ...P(700, 500)] }] }),
    () => call('draw', { shapes: [{ type: 'circle', from: P(40, 400), to: P(340, 510), text: 'Hier klik je om te verzenden' }, { type: 'arrow', from: P(700, 700), to: P(350, 470) }] }),
    () => call('request_confirmation', { kind: 'send', summary: 'Mail naar Sanne met als onderwerp "Offerte" en 1 bijlage.' }),
    () => ({ role: 'assistant', content: 'De mail is verstuurd en ik heb laten zien waar de knop zit.' }),
  ];
  const mock = http.createServer((q, r) => { let b = ''; q.on('data', x => (b += x)).on('end', () => { times.push(Date.now()); bodies.push(JSON.parse(b)); log('model <-', JSON.stringify(bodies.at(-1).messages.findLast(m => m.role === 'tool')?.content)); const last = bodies.at(-1).messages.findLast(m => m.role === 'tool')?.content ?? '';
    // Someone really used the mouse: do what a model would do and repeat that round.
    if (/the user is using the mouse/.test(last)) { takeovers++; bodies.pop(); times.pop(); }
    const n = bodies.length - 1; r.setHeader('content-type', 'application/json'); r.end(JSON.stringify({ choices: [{ message: script[n]() }], usage: { prompt_tokens: 1200, completion_tokens: 40 } })); }); });
  await new Promise(r => mock.listen(0, '127.0.0.1', r));
  g.settings.save({ provider: 'custom', lang: 'nl', providers: { custom: { model: 'mock', baseURL: `http://127.0.0.1:${mock.address().port}/v1` } } });
  g.settings.setKey('custom', 'geheim-123');
  ok('key is stored encrypted', !fs.readFileSync(path.join(OUT, 'data', 'settings.json'), 'utf8').includes('geheim-123') && g.settings.getKey('custom') === 'geheim-123');
  ok('windows never receive the key', !JSON.stringify(g.settings.publicView()).includes('geheim-123') && !JSON.stringify(g.settings.publicView()).includes('keyEnc'));

  g.W.panel.reload(); await wait(700);
  g.showPanel(true); await wait(200);
  await g.W.panel.webContents.executeJavaScript(`(()=>{const i=document.getElementById('input');i.value='Verstuur de offerte naar Sanne en laat zien hoe je dat doet';i.dispatchEvent(new KeyboardEvent('keydown',{key:'Enter',bubbles:true}))})()`);
  for (let i = 0; i < 700 && bodies.length < 5; i++) { if (g.computer.frame && bodies.length === 4) await snap(g.W.panel, 'panel-busy.png'); await wait(40); }
  await wait(600);
  await snap(g.W.panel, 'panel-confirm.png'); await snap(g.W.overlay, 'overlay.png');
  ok('waits for the person before a risky action', bodies.length === 5 && g.agent.running, `requests ${bodies.length}`);
  await g.W.panel.webContents.executeJavaScript(`document.getElementById('yes').click()`);
  await Promise.race([g.agent.done, wait(8000)]);
  await wait(300); await snap(g.W.panel, 'panel-done.png');

  const s = await look();
  ok('typed text arrives exactly, after ctrl+a', s.text === TEXT, JSON.stringify(s));
  ok('clicked the button once', JSON.stringify(s.log) === '["click"]', JSON.stringify(s.log));
  const drag = s.drag.map(parseFloat);
  ok('dragged to the right place (within 4 px)', Math.abs(drag[0] - 360) < 4 && Math.abs(drag[1] - 640) < 4, s.drag);
  ok('scrolled down and back up', s.scroll === 0);
  ok('approval reaches the model', /approved/.test(bodies[5]?.messages.findLast(m => m.role === 'tool')?.content), '');
  ok('task finished', !g.agent.running && bodies.length === 6, bodies.length);
  const pics = bodies.flatMap(b => b.messages).flatMap(m => (Array.isArray(m.content) ? m.content : [])).filter(c => c.image_url).map(c => c.image_url.url.split(',')[1]);
  const uniq = [...new Set(pics)]; // [0] is the user's own monitor: never written to disk
  uniq.slice(1).forEach((p, i) => fs.writeFileSync(path.join(OUT, `shot${i + 1}.jpg`), Buffer.from(p, 'base64')));
  console.log('times the person took over:', takeovers);
  console.log('ms between rounds:', times.slice(1).map((t, i) => t - times[i]).join(' '));

  g.openSettings(); await wait(900); await snap(g.W.settings, 'settings.png');
  for (const [i, n] of [[1, 'voice'], [2, 'control'], [3, 'safety']]) { await g.W.settings.webContents.executeJavaScript(`document.querySelectorAll('nav button')[${i}].click()`); await wait(150); await snap(g.W.settings, `settings-${n}.png`); }
  target.kill(); mock.close();
  console.log(results.every(Boolean) ? 'ALL OK' : 'SOME FAILED', OUT);
  app.exit(results.every(Boolean) ? 0 : 1);
})().catch(e => { console.log('FAIL', e.stack); app.exit(1); });
