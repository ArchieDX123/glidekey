// Plays recordings to the listener as a microphone would: node test/listen-bench.mjs <dir> [old detector]
import fs from 'node:fs';
import path from 'node:path';
import ort from 'onnxruntime-node';
import { Parakeet } from '../src/main/parakeet.js';
import { Listener, voiceDetector } from '../src/main/listener.js';
const [, , dir, old] = process.argv, ref = JSON.parse(fs.readFileSync(path.join(dir, 'ref.json'), 'utf8'));
const read = i => { const b = fs.readFileSync(path.join(dir, 'wav', i + '.wav')); let o = 12; while (b.toString('latin1', o, o + 4) !== 'data') o += 8 + b.readUInt32LE(o + 4);
  const fl = b.readUInt16LE(20) === 3, s = b.readUInt16LE(34) / 8; return Float32Array.from({ length: Math.floor((b.length - o - 8) / s) }, (_, k) => { const at = o + 8 + k * s; return fl ? (s === 8 ? b.readDoubleLE(at) : b.readFloatLE(at)) : b.readInt16LE(at) / 32768; }); };
const rms = a => Math.sqrt(a.reduce((x, v) => x + v * v, 0) / a.length), scale = (a, r) => { const g = r / rms(a); return a.map(v => v * g); };
const cat = (...p) => { const o = new Float32Array(p.reduce((n, a) => n + a.length, 0)); let i = 0; for (const a of p) { o.set(a, i); i += a.length; } return o; };
const quiet = s => new Float32Array(Math.round(s * 16000)), add = (a, b) => a.map((v, i) => v + b[i % b.length]);
const hiss = (n, r) => Float32Array.from({ length: n }, () => (Math.random() - 0.5) * r * 3.46);
/** Splits at the quietest spot near the middle, like someone stopping to think. */
const pause = (a, s) => { let best = 0, low = 9; for (let i = a.length * 0.35 | 0; i < a.length * 0.65; i += 400) { const e = rms(a.subarray(i, i + 1600)); if (e < low) { low = e; best = i + 800; } } return cat(a.subarray(0, best), quiet(s), a.subarray(best)); };
const asr = await Parakeet.open(path.join(dir, 'm')), vad = await ort.InferenceSession.create(new Uint8Array(fs.readFileSync(new URL('../src/main/silero-vad.onnx', import.meta.url))));
const Old = old && (await import('file:///' + path.resolve(old).replaceAll('\\', '/'))).Vad;
async function play(sound, { you } = {}) {
  const out = [];
  const l = new Listener({ probability: voiceDetector(ort, vad), transcribe: p => asr.transcribe(p), onText: t => out.push(t), onError: e => console.log(e) });
  if (you) l.you = you;
  sound = add(cat(quiet(0.6), sound, quiet(2.5)), hiss(16000, 0.0008));
  let before = 0; const o = Old && new Old(() => before++);
  for (let i = 0; i + 512 <= sound.length; i += 512) { const b = sound.slice(i, i + 512); await l.push(b); if (l.busy) await l.busy; o?.push(b); }
  return { out, before };
}
const norm = s => s.toLowerCase().normalize('NFD').replace(/\p{M}/gu, '').replace(/[^\p{L}\p{N}]+/gu, ' ').trim().split(' ');
const right = (i, t) => { const h = norm(t), r = norm(ref[i]); return Math.round(r.filter(w => h.includes(w)).length / r.length * 100); };
const N = 8, talk = k => scale(cat(read(14 + k), read(15 + k), read(16 + k)), 0.05 * 10 ** (-16 / 20));
const report = (name, rows, want) => console.log(`${name}: one instruction in ${rows.filter(r => r.out.length === want).length} of ${rows.length}`, Old ? `(old detector: ${rows.filter(r => r.before === want).length})` : '', rows[0].words ? `| words right ${Math.round(rows.reduce((s, r) => s + r.words, 0) / rows.length)}%` : '', '| pieces', rows.map(r => r.out.length).join(' '));
const run = async f => { const rows = []; for (let i = 0; i < N; i++) { const r = await f(i); rows.push({ ...r, words: right(i, r.out.join(' ')) }); } return rows; };
report('quiet room', await run(i => play(scale(read(i), 0.05), { you: 0.06 })), 1);
report('pause of 0.6 s halfway', await run(i => play(pause(scale(read(i), 0.05), 0.6), { you: 0.06 })), 1);
report('pause of 1.2 s halfway', await run(i => play(pause(scale(read(i), 0.05), 1.2), { you: 0.06 })), 1);
report('others talking, before, during and after', await run(i => { const a = cat(quiet(3), scale(read(i), 0.05), quiet(3)); return play(add(a, talk(i % 4)), { you: 0.06 }); }), 1);
const none = []; for (let i = 0; i < 4; i++) none.push(await play(talk(i), { you: 0.06 }));
console.log('only others talking: heard', none.map(r => r.out.length).join(' '), '(should be 0)', 'old', none.map(r => r.before).join(' '));
const bang = cat(...Array.from({ length: 12 }, () => cat(hiss(2400, 0.08).map((v, i) => v * Math.exp(-i / 500)), quiet(0.15)))), r = await play(cat(bang, hiss(32000, 0.03)));
console.log('knocking and hissing: heard', r.out.length, r.out, 'old', r.before);
