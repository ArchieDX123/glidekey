// Downloads the speech model once and keeps the speech process running while it is needed.
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { app, utilityProcess, net } from 'electron';

// Pinned to one version, and every file is checked, so nobody can swap the model later.
const BASE = 'https://huggingface.co/istupakov/parakeet-tdt-0.6b-v3-onnx/resolve/2b137ccbd5ba5421c1e1391a227af0ab94a9beb5/';
export const FILES = [
  { name: 'encoder-model.int8.onnx', size: 636386400, sha256: 'e8d4ad9e39f32d3fa75d7b688bd125fb9e4e471f84ef633254d8407982c80642' },
  { name: 'decoder_joint-model.int8.onnx', size: 23543873, sha256: 'd72f8bc415771d70a03ce0bc5cb4d585ea1affb38d6c8177b44552915e5863b6' },
  { name: 'nemo128.onnx', size: 138778, sha256: '52a876971ab68a567d3654ae5790234601146ca2808381204e00fdc5b99a3c07' },
  { name: 'vocab.txt', size: 93939, sha256: 'd58544679ea4bc6ac563d1f545eb7d474bd6cfa467f0a6e2c1dc1c7d37e3c35d' },
];
const TOTAL = FILES.reduce((s, f) => s + f.size, 0);
const dir = () => process.env.GLIDEKEY_SPEECH ?? path.join(app.getPath('userData'), 'speech');
let child, wantsText, idle, downloading, on = () => {};

export const installed = () => FILES.every(f => fs.statSync(path.join(dir(), f.name), { throwIfNoEntry: false })?.size === f.size);
async function download() {
  await fs.promises.mkdir(dir(), { recursive: true });
  let done = 0, shown = -1;
  for (const f of FILES) {
    const file = path.join(dir(), f.name), tmp = file + '.part';
    if (fs.statSync(file, { throwIfNoEntry: false })?.size === f.size) { done += f.size; continue; }
    const r = await net.fetch(BASE + f.name);
    if (!r.ok) throw new Error(`download failed (${r.status})`);
    const out = await fs.promises.open(tmp, 'w'), hash = crypto.createHash('sha256');
    try {
      for await (const part of r.body) {
        hash.update(part); await out.write(part); done += part.length;
        const pct = Math.min(99, Math.floor(done / TOTAL * 100));
        if (pct !== shown) on({ loading: (shown = pct), mb: Math.round(TOTAL / 1e6) });
      }
    } finally { await out.close(); }
    if (hash.digest('hex') !== f.sha256) { await fs.promises.rm(tmp); throw new Error('the downloaded speech model is damaged; try again'); }
    await fs.promises.rename(tmp, file);
  }
}
/** Starts listening. local = also turn speech into text here; otherwise finished sentences come back as audio. */
export async function start({ local, onEvent }) {
  clearTimeout(idle);
  on = onEvent;
  if (child && wantsText === local) { child.postMessage({ reset: true }); on({ ready: true }); return; }
  stop();
  if (local && !installed()) await (downloading ??= download().finally(() => { downloading = null; }));
  if (child) return;
  wantsText = local;
  on({ loading: 99, mb: Math.round(TOTAL / 1e6) });
  const c = child = utilityProcess.fork(path.join(path.dirname(fileURLToPath(import.meta.url)), 'speech-process.js'), [], { serviceName: 'Glidekey speech' });
  c.on('message', m => { if (c === child) on(m); });
  c.on('exit', code => { if (c === child) { child = null; if (code) on({ error: `speech recognition stopped (${code})`, fatal: true }); } });
  c.postMessage({ start: { dir: local ? dir() : null } });
}
export const push = block => child?.postMessage({ block });
/** The model takes about 1 GB of memory, so let it go after a while without use. */
export function rest() { clearTimeout(idle); child?.postMessage({ reset: true }); idle = setTimeout(stop, 10 * 60000); }
export function stop() { clearTimeout(idle); const c = child; child = null; c?.kill(); }
