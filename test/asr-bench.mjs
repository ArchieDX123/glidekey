// Speech recognition on recordings: node test/asr-bench.mjs <dir> parakeet <count>. Mixes in other speakers at several levels.
import fs from 'node:fs';
import path from 'node:path';
const [, , dir, engine, count = 10] = process.argv;
const ref = JSON.parse(fs.readFileSync(path.join(dir, 'ref.json'), 'utf8'));
const read = i => { const b = fs.readFileSync(path.join(dir, 'wav', i + '.wav')); let o = 12; while (b.toString('latin1', o, o + 4) !== 'data') o += 8 + b.readUInt32LE(o + 4);
  const fmt = b.readUInt16LE(20), bits = b.readUInt16LE(34), rate = b.readUInt32LE(24), n = Math.floor((b.length - o - 8) / (bits / 8)); if (rate !== 16000) throw new Error('rate ' + rate);
  return Float32Array.from({ length: n }, (_, k) => fmt === 3 ? (bits === 64 ? b.readDoubleLE(o + 8 + k * 8) : b.readFloatLE(o + 8 + k * 4)) : b.readInt16LE(o + 8 + k * 2) / 32768); };
const rms = a => Math.sqrt(a.reduce((s, v) => s + v * v, 0) / a.length);
const mix = (a, others, snr) => { const sum = a.map((_, i) => others.reduce((s, o) => s + o[i % o.length], 0)), g = rms(a) / rms(sum) / 10 ** (snr / 20); return a.map((v, i) => v + sum[i] * g); };
const norm = s => s.toLowerCase().normalize('NFD').replace(/\p{M}/gu, '').replace(/[^\p{L}\p{N}]+/gu, ' ').trim().split(' ');
const wer = (r, h) => { let p = h.map((_, i) => i + 1); p.unshift(0); for (let i = 1; i <= r.length; i++) { const c = [i]; for (let j = 1; j <= h.length; j++) c[j] = Math.min(p[j] + 1, c[j - 1] + 1, p[j - 1] + (r[i - 1] !== h[j - 1])); p = c; } return p.at(-1); };
let run;
const { Parakeet } = await import('../src/main/parakeet.js'), p = await Parakeet.open(path.join(dir, 'm'), Number(process.env.THREADS) || undefined);
run = a => p.transcribe(a);
await run(new Float32Array(16000));
for (const snr of [Infinity, 10, 5]) {
  let err = 0, words = 0, ms = 0, sec = 0;
  for (let i = 0; i < count; i++) {
    const a = read(i), x = snr === Infinity ? a : mix(a, [read(i + 11), read(i + 12)], snr), t = performance.now(), h = await run(x);
    ms += performance.now() - t; sec += a.length / 16000; const r = norm(ref[i]); err += wer(r, norm(h)); words += r.length;
    if (i < 2) console.log('   ', h);
  }
  console.log(engine, 'others at', snr, 'dB: wrong words', (err / words * 100).toFixed(1) + '%', '| ms per second of speech', (ms / sec).toFixed(0), '| avg', (ms / count).toFixed(0), 'ms for', (sec / count).toFixed(1), 's');
}
