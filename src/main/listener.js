// Turns a live microphone into finished instructions: finds speech, ignores people in the background,
// waits until a sentence is really over, and shows what was heard so far.

const RATE = 16000, BLOCK = 512, MS = BLOCK / RATE * 1000;     // one block is 32 ms
const START = 3, PRE = 14;                                      // blocks of speech that open a sentence; lead-in that is kept
const LOOK = 420, DONE = 850, OPEN = 1900, MAX = 45000;         // ms: first look, end after a finished sentence, end after an open one, longest sentence
const LIVE = 900;                                               // ms between live texts
const FAR = 0.4;                                                // someone this much quieter than you (8 dB) is in the background
const FORGET = 0.5 ** (1 / (45000 / MS));                       // your usual volume halves in 45 s, so moving away from the microphone is no problem

/** Does this sound like someone who has more to say? */
export function unfinished(text) {
  const s = text.trim();
  if (!s || /(,|-|\.\.\.|…)$/.test(s)) return true;
  const last = s.toLowerCase().replace(/[.!?]+$/, '').split(/\s+/).at(-1);
  return /^(en|of|maar|want|dus|dan|als|dat|die|de|het|een|naar|met|van|voor|op|in|om|te|uh+|uhm|eh+|ehm|euh|and|or|but|so|then|if|that|the|a|an|to|with|of|for|on|um+|er|et|ou|mais|le|la|les|un|une|und|oder|aber|der|das|ein|eine|mit)$/.test(last);
}
const rms = b => { let s = 0; for (const v of b) s += v * v; return Math.sqrt(s / b.length); };

export class Listener {
  /** o: { probability(block), transcribe(pcm) | null, onText(text), onLive(text), onAudio(pcm), onLevel(0..1) } */
  constructor(o) { this.o = o; this.you = 0; this.smooth = 0; this.queue = Promise.resolve(); this.reset(); }
  reset() { this.pre = []; this.buf = null; this.run = 0; this.turn = (this.turn ?? 0) + 1; }

  /** Blocks are handled strictly one after another. */
  push(block) { return (this.queue = this.queue.then(() => this.step(block)).catch(e => this.o.onError?.(e))); }

  async step(block) {
    const level = rms(block), p = await this.o.probability(block);
    // Within a sentence, compare with this sentence; before it, with how loud you usually are.
    this.smooth += (level - this.smooth) * (level > this.smooth ? 0.35 : 0.12);
    this.you *= FORGET;
    const near = this.smooth > FAR * Math.max(this.buf ? this.peak : 0, this.you);
    const speech = p > (this.buf ? 0.35 : 0.5) && near;
    this.o.onLevel?.(speech ? Math.min(1, 0.25 + level * 7) : 0);
    if (!this.buf) {
      this.pre.push(block); if (this.pre.length > PRE) this.pre.shift();
      this.run = speech ? this.run + 1 : 0;
      if (this.run < START) return;
      Object.assign(this, { buf: this.pre, pre: [], quiet: 0, voiced: this.run, sum: 0, peak: this.smooth, text: null, liveAt: LIVE, turn: this.turn + 1 });
      return;
    }
    this.buf.push(block);
    if (speech) { this.quiet = 0; this.voiced++; this.sum += level; this.peak = Math.max(this.peak * 0.997, this.smooth); this.text = null; } else this.quiet++;
    const quiet = this.quiet * MS, long = this.buf.length * MS;
    if (this.o.transcribe) {
      if (quiet >= LOOK && this.text === null && !this.busy) this.look(true);
      else if (!this.quiet && long - this.liveAt > LIVE && long < 30000 && !this.busy) { this.liveAt = long; this.look(false); }
    }
    const end = !this.o.transcribe ? 900 : this.text === null ? Infinity : unfinished(this.text) ? OPEN : DONE;
    if (quiet >= end || long > MAX) await this.finish();
  }

  /** Reads what there is so far, without holding up the microphone. */
  look(final) {
    const turn = this.turn, at = this.voiced;
    this.busy = this.o.transcribe(this.pcm()).then(text => {
      if (turn !== this.turn || !this.buf) return;
      if (final && this.voiced === at) this.text = text; // nothing was added in the meantime
      this.o.onLive?.(text);
    }, e => { if (turn === this.turn) this.text = ''; this.o.onError?.(e); }).finally(() => { this.busy = null; });
  }
  pcm() { const out = new Float32Array(this.buf.length * BLOCK); this.buf.forEach((b, i) => out.set(b, i * BLOCK)); return out; }

  async finish() {
    const pcm = this.pcm(), { voiced } = this, loud = this.sum / Math.max(1, voiced);
    let { text } = this;
    this.reset();
    if (voiced * MS < 180 || loud < FAR * this.you) return this.o.onLive?.('');
    this.you = this.you ? this.you * 0.7 + loud * 0.3 : loud;
    if (!this.o.transcribe) return this.o.onAudio(pcm);
    if (text === null) text = await this.o.transcribe(pcm);
    this.o.onLive?.('');
    if (text) this.o.onText(text);
  }
}

/** Silero voice detection: how likely it is that a block holds a voice, whatever its volume. */
export function voiceDetector(ort, session) {
  let state = new ort.Tensor('float32', new Float32Array(256), [2, 1, 128]), tail = new Float32Array(64);
  const sr = new ort.Tensor('int64', [BigInt(RATE)], []);
  return async block => {
    const x = new Float32Array(BLOCK + 64); x.set(tail); x.set(block, 64); tail = x.slice(-64);
    const r = await session.run({ input: new ort.Tensor('float32', x, [1, x.length]), state, sr });
    state = r.stateN;
    return r.output.data[0];
  };
}
