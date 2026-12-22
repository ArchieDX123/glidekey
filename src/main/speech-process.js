// Runs apart from the app, so speech recognition never makes the panel or the mouse stutter.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import ort from 'onnxruntime-node';
import { Parakeet } from './parakeet.js';
import { Listener, voiceDetector } from './listener.js';

const port = process.parentPort, post = m => port.postMessage(m);
let listener, asr;

async function start({ dir }) {
  const file = path.join(path.dirname(fileURLToPath(import.meta.url)), 'silero-vad.onnx');
  const vad = await ort.InferenceSession.create(new Uint8Array(fs.readFileSync(file)), { intraOpNumThreads: 1, interOpNumThreads: 1 });
  if (dir) { asr = await Parakeet.open(dir); await asr.transcribe(new Float32Array(16000)); }
  let n = 0;
  listener = new Listener({
    probability: voiceDetector(ort, vad),
    transcribe: asr && (pcm => asr.transcribe(pcm)),
    onText: text => post({ text }), onLive: live => post({ live }), onAudio: audio => post({ audio }),
    onLevel: level => { if (n++ % 2 === 0) post({ level }); },
    onError: e => post({ error: e.message }),
  });
  post({ ready: true });
}
port.on('message', ({ data: m }) => {
  if (m.start) start(m.start).catch(e => post({ error: e.message, fatal: true }));
  else if (m.block) listener?.push(m.block);
  else if (m.reset) listener?.reset();
});
