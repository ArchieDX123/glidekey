import { pipeline, env } from '/node_modules/@huggingface/transformers/dist/transformers.min.js';
env.allowLocalModels = false;
env.backends.onnx.wasm.numThreads = Math.max(2, Math.min(8, navigator.hardwareConcurrency - 2));
env.backends.onnx.wasm.wasmPaths = new URL('/node_modules/onnxruntime-web/dist/', self.location.origin).href;

let current, asr;
async function open(model, progress_callback) {
  // On the processor on purpose: WebGPU measured several times slower with this model.
  const p = await pipeline('automatic-speech-recognition', model, { dtype: 'q8', device: 'wasm', progress_callback });
  await p(new Float32Array(16000), { language: 'en', task: 'transcribe' }); // warms up before the first real sentence
  return p;
}
const load = model => {
  if (current === model) return asr;
  current = model;
  const files = {};
  const progress_callback = p => {
    if (p.status !== 'progress' || !p.total) return;
    files[p.file] = [p.loaded, p.total];
    const [a, b] = Object.values(files).reduce(([x, y], [l, t]) => [x + l, y + t], [0, 0]);
    if (b > 5e6) postMessage({ state: { loading: Math.round(a / b * 100), mb: Math.round(b / 1e6) } });
  };
  asr = open(model, progress_callback)
    .then(p => { postMessage({ state: { ready: true } }); return p; })
    .catch(e => { current = undefined; throw e; });
  return asr;
};
let queue = Promise.resolve();
onmessage = ({ data }) => { queue = queue.then(() => job(data)); };
async function job({ id, warm, pcm, model, lang }) {
  try {
    const p = await load(model);
    if (warm) return;
    postMessage({ state: { busy: true } });
    const r = await p(pcm, { language: lang, task: 'transcribe' });
    postMessage({ id, text: r.text });
  } catch (e) {
    postMessage({ state: { error: e.message } });
    if (id) postMessage({ id, text: '' });
  } finally { if (!warm) postMessage({ state: { busy: false } }); }
}
