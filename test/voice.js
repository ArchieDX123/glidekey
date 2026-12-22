// Speech: a WAV file through the real detector and the local model. No microphone, no mouse.
import fs from 'node:fs';
import path from 'node:path';
import { app } from 'electron';
app.setPath('userData', path.join(process.env.OUT, 'data-voice')); // keeps the downloaded model between runs
process.env.GLIDEKEY_TEST = '1';
setTimeout(() => { console.log('FAIL timeout'); app.exit(1); }, 280000);
(async () => {
  const { start } = await import('../src/main/main.js');
  const g = await start(), eng = g.W.engine.webContents;
  let last = 0;
  g.W.panel.webContents.send = (ch, d) => { if (ch === 'voice-state' && (d.error || d.device || d.loading >= last + 25)) { last = d.loading ?? last; console.log(JSON.stringify(d)); } };
  const b64 = fs.readFileSync(process.env.WAV).toString('base64');
  const run = () => eng.executeJavaScript(`(async () => {
    const { Vad } = await import('./engine-vad.js');
    const bytes = Uint8Array.from(atob('${b64}'), c => c.charCodeAt(0));
    const a = (await new OfflineAudioContext(1, 1, 16000).decodeAudioData(bytes.buffer)).getChannelData(0);
    const pcm = new Float32Array(a.length + 40000); pcm.set(a, 8000);
    const parts = []; const v = new Vad(p => parts.push(p));
    for (let i = 0; i + 512 <= pcm.length; i += 512) v.push(pcm.slice(i, i + 512).map(x => x + (Math.random() - .5) * .002));
    return { threads: crossOriginIsolated, parts: parts.map(p => p.length / 16000), pcm: parts.map(p => Array.from(p)) };
  })()`);
  const r = await run();
  console.log('isolated', r.threads, 'speech parts (s)', r.parts);
  for (const model of (process.env.MODELS ?? 'onnx-community/whisper-small').split(',')) for (const k of [1, 2, 3]) {
    const t = Date.now(), text = [];
    for (const pcm of r.pcm) text.push(await g.engine('transcribe', { pcm: new Float32Array(pcm), model, lang: 'en' }));
    console.log(model, k === 1 ? 'first' : 'again', Date.now() - t, 'ms', JSON.stringify(text.join(' ')));
  }
  app.exit(0);
})().catch(e => { console.log(e.stack); app.exit(1); });
