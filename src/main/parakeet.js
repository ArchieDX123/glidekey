// Speech recognition with NVIDIA Parakeet TDT 0.6b v3 (25 European languages), on the processor.
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import ort from 'onnxruntime-node';

const T = ort.Tensor;
const STATE = [2, 1, 640], MAX_PER_FRAME = 10;

export class Parakeet {
  static async open(dir, threads = Math.max(2, Math.min(8, Math.ceil(os.cpus().length / 2)))) {
    const s = new Parakeet(), opt = n => ({ executionProviders: ['cpu'], intraOpNumThreads: n, graphOptimizationLevel: 'all' });
    [s.features, s.encoder, s.decoder] = await Promise.all([
      ort.InferenceSession.create(path.join(dir, 'nemo128.onnx'), opt(1)),
      ort.InferenceSession.create(path.join(dir, 'encoder-model.int8.onnx'), opt(threads)),
      ort.InferenceSession.create(path.join(dir, 'decoder_joint-model.int8.onnx'), opt(1)),
    ]);
    s.vocab = fs.readFileSync(path.join(dir, 'vocab.txt'), 'utf8').trimEnd().split('\n').map(l => l.slice(0, l.lastIndexOf(' ')));
    s.blank = s.vocab.indexOf('<blk>');
    return s;
  }

  /** 16 kHz mono samples -> text with punctuation. */
  async transcribe(pcm) {
    const f = await this.features.run({ waveforms: new T('float32', pcm, [1, pcm.length]), waveforms_lens: new T('int64', [BigInt(pcm.length)], [1]) });
    const e = await this.encoder.run({ audio_signal: f.features, length: f.features_lens });
    const [, dim, frames] = e.outputs.dims, enc = e.outputs.data, n = Math.min(frames, Number(e.encoded_lengths.data[0]));
    let s1 = new T('float32', new Float32Array(1280), STATE), s2 = new T('float32', new Float32Array(1280), STATE);
    const out = [], one = new T('int32', [1], [1]);
    for (let t = 0, here = 0; t < n;) {
      const frame = new Float32Array(dim);
      for (let i = 0; i < dim; i++) frame[i] = enc[i * frames + t];
      const r = await this.decoder.run({
        encoder_outputs: new T('float32', frame, [1, dim, 1]), targets: new T('int32', [out.at(-1) ?? this.blank], [1, 1]),
        target_length: one, input_states_1: s1, input_states_2: s2,
      });
      const l = r.outputs.data, V = this.vocab.length;
      let token = 0, skip = V;
      for (let i = 1; i < V; i++) if (l[i] > l[token]) token = i;
      for (let i = V + 1; i < l.length; i++) if (l[i] > l[skip]) skip = i;
      skip -= V;
      if (token !== this.blank) { out.push(token); s1 = r.output_states_1; s2 = r.output_states_2; here++; }
      if (skip) { t += skip; here = 0; } else if (token === this.blank || here >= MAX_PER_FRAME) { t++; here = 0; }
    }
    return out.map(i => this.vocab[i]).filter(w => !/^<.*>$/.test(w)).join('').replaceAll('\u2581', ' ').trim();
  }
}
