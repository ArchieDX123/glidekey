// Speech through the real app process and the real model: OUT=... WAV=a.wav,b.wav electron test/voice.js. No microphone, no mouse.
import fs from 'node:fs';
import path from 'node:path';
import { app } from 'electron';
app.setPath('userData', path.join(process.env.OUT, 'data-voice'));
setTimeout(() => { console.log('FAIL timeout'); app.exit(1); }, 100000);
app.whenReady().then(async () => {
  const speech = await import('../src/main/speech.js');
  let t0 = Date.now(), ready, end = 0, last = -1, resolve;
  const onEvent = m => {
    if (m.loading >= last + 25) { last = m.loading; console.log('loading', m.loading, '%'); }
    if (m.ready) { console.log('ready after', Date.now() - t0, 'ms'); ready(); }
    if (m.live) console.log('  live:', m.live.slice(0, 90));
    if (m.text) { console.log('text', Date.now() - end, 'ms after the last sound:', m.text); resolve?.(); }
    if (m.error) { console.log('FAIL', m.error); app.exit(1); }
  };
  const up = new Promise(r => (ready = r));
  await speech.start({ local: true, onEvent }); await up;
  for (const f of process.env.WAV.split(',')) {
    const b = fs.readFileSync(f); let o = 12; while (b.toString('latin1', o, o + 4) !== 'data') o += 8 + b.readUInt32LE(o + 4);
    const fl = b.readUInt16LE(20) === 3, s = b.readUInt16LE(34) / 8, a = Float32Array.from({ length: Math.floor((b.length - o - 8) / s) }, (_, k) => { const at = o + 8 + k * s; return fl ? (s === 8 ? b.readDoubleLE(at) : b.readFloatLE(at)) : b.readInt16LE(at) / 32768; });
    const top = a.reduce((m, v) => Math.max(m, Math.abs(v)), 0); let stop = a.length; while (stop > 0 && Math.abs(a[stop - 1]) < top * 0.06) stop--;
    const said = new Promise(r => (resolve = r)), start = Date.now(); let i = 0, done = false; said.then(() => (done = true));
    while (!done) { const due = (Date.now() - start) * 16; for (; i < due; i += 512) speech.push(Float32Array.from({ length: 512 }, (_, k) => (a[i + k] ?? 0) + (Math.random() - 0.5) * 0.001)); if (!end && i >= stop) end = Date.now(); await new Promise(r => setTimeout(r, 10)); }
    end = 0;
  }
  speech.stop(); app.exit(0);
});
