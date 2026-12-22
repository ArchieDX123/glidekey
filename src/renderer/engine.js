import { Vad } from './engine-vad.js';
// Hidden window: live screen stream, microphone with speech detection, local speech recognition.
let stream, sourceId, reader, frame, waiting = [];

async function capture({ sourceId: id }) {
  if (id === sourceId && stream?.active) return;
  stopCapture();
  stream = await navigator.mediaDevices.getUserMedia({ audio: false, video: { mandatory: {
    chromeMediaSource: 'desktop', chromeMediaSourceId: id, maxWidth: 7680, maxHeight: 7680, maxFrameRate: 30 } } });
  sourceId = id;
  reader = new MediaStreamTrackProcessor({ track: stream.getVideoTracks()[0] }).readable.getReader();
  pump(reader);
}
async function pump(r) {
  try {
    for (;;) {
      const { value, done } = await r.read();
      if (done || r !== reader) { value?.close(); return; }
      frame?.close();
      frame = value;
      waiting.splice(0).forEach(f => f());
    }
  } catch { /* stream ended */ }
}
function stopCapture() {
  stream?.getTracks().forEach(t => t.stop());
  frame?.close();
  stream = reader = frame = sourceId = undefined;
}
const sleep = ms => new Promise(r => setTimeout(r, ms));
const tiny = new OffscreenCanvas(96, 54), tctx = tiny.getContext('2d', { willReadFrequently: true });
function thumb() { tctx.drawImage(frame, 0, 0, 96, 54); return tctx.getImageData(0, 0, 96, 54).data; }

/** Wait until the picture stops changing, so the model does not see half-open menus. Leaves early when nothing happens. */
async function settled({ idle = 140, quiet = 70, max = 600 } = {}) {
  let prev = thumb(), changedAt = 0;
  for (const t0 = performance.now(); ;) {
    await sleep(33);
    const now = thumb(), t = performance.now();
    let changed = 0;
    for (let i = 0; i < now.length; i += 4) if (Math.abs(now[i] - prev[i]) + Math.abs(now[i + 1] - prev[i + 1]) + Math.abs(now[i + 2] - prev[i + 2]) > 36) changed++;
    prev = now;
    if (changed >= 26) changedAt = t; // over 0.5 % of the picture; less is a blinking caret
    if (t - t0 > max || (changedAt ? t - changedAt > quiet && t - t0 > idle / 2 : t - t0 > idle)) return;
  }
}
async function grab({ width, height, region, settle }) {
  if (!frame) await Promise.race([new Promise(r => waiting.push(r)), sleep(4000).then(() => { throw new Error('No screen image received'); })]);
  if (!region && settle !== false) await settled(settle || undefined);
  const W = frame.displayWidth, H = frame.displayHeight, c = new OffscreenCanvas(width, height), ctx = c.getContext('2d');
  ctx.imageSmoothingQuality = 'high';
  const r = region ?? { x: 0, y: 0, width: 1, height: 1 };
  ctx.drawImage(frame, r.x * W, r.y * H, r.width * W, r.height * H, 0, 0, width, height);
  const bytes = new Uint8Array(await (await c.convertToBlob({ type: 'image/jpeg', quality: 0.86 })).arrayBuffer());
  let s = '';
  for (let i = 0; i < bytes.length; i += 32768) s += String.fromCharCode(...bytes.subarray(i, i + 32768));
  return btoa(s);
}

// ---------- microphone ----------
let mic, audio, worker, opts = {};
async function listen(o) {
  if (!o.on) {
    mic?.getTracks().forEach(t => t.stop());
    await audio?.close();
    mic = audio = undefined;
    return;
  }
  opts = o;
  mic = await navigator.mediaDevices.getUserMedia({ audio: { channelCount: 1, echoCancellation: true, noiseSuppression: true, autoGainControl: true } });
  audio = new AudioContext({ sampleRate: 16000 });
  await audio.audioWorklet.addModule('mic-worklet.js');
  const node = new AudioWorkletNode(audio, 'mic');
  audio.createMediaStreamSource(mic).connect(node);
  const vad = new Vad(onSpeech);
  let n = 0;
  node.port.onmessage = ({ data }) => { const level = vad.push(data); if (n++ % 2 === 0) glide.send('voice-level', level); };
  if (o.local) recognizer({ warm: true, model: o.model });
}

function onSpeech(pcm) { if (opts.local) recognizer({ pcm, model: opts.model, lang: opts.lang }); else glide.send('voice-audio', wav(pcm)); }

function wav(pcm) {
  const b = new DataView(new ArrayBuffer(44 + pcm.length * 2)), str = (o, s) => [...s].forEach((c, i) => b.setUint8(o + i, c.charCodeAt(0)));
  str(0, 'RIFF'); b.setUint32(4, 36 + pcm.length * 2, true); str(8, 'WAVEfmt '); b.setUint32(16, 16, true); b.setUint16(20, 1, true); b.setUint16(22, 1, true);
  b.setUint32(24, 16000, true); b.setUint32(28, 32000, true); b.setUint16(32, 2, true); b.setUint16(34, 16, true); str(36, 'data'); b.setUint32(40, pcm.length * 2, true);
  pcm.forEach((v, i) => b.setInt16(44 + i * 2, Math.max(-1, Math.min(1, v)) * 32767, true));
  return new Uint8Array(b.buffer);
}
let jobs = new Map(), jobId = 0;
function recognizer(msg) {
  if (!worker) {
    worker = new Worker('whisper-worker.js', { type: 'module' });
    worker.onerror = e => glide.send('voice-state', { error: e.message || 'speech worker failed' });
    worker.onmessage = ({ data }) => {
      if (data.state) glide.send('voice-state', data.state);
      if ('text' in data) { const j = jobs.get(data.id); jobs.delete(data.id); j ? j(data.text) : glide.send('voice-text', data.text); }
    };
  }
  worker.postMessage(msg, msg.pcm ? [msg.pcm.buffer] : []);
}
const transcribe = ({ pcm, model, lang }) => new Promise(r => { const id = ++jobId; jobs.set(id, r); recognizer({ id, pcm, model, lang }); });

const methods = { capture, stopCapture, grab, listen, transcribe };
glide.on('call', async ({ id, method, args }) => {
  try { glide.send('engine-reply', { id, value: await methods[method](args) }); }
  catch (e) { glide.send('engine-reply', { id, error: e.message || String(e) }); }
});
