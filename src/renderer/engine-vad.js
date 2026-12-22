/** Energy based speech detection with a moving noise floor. 32 ms blocks at 16 kHz. */
export class Vad {
  constructor(onSpeech) { this.cb = onSpeech; this.floor = 0.004; this.pre = []; this.buf = null; this.quiet = 0; this.loud = 0; }
  push(block) {
    let e = 0;
    for (const v of block) e += v * v;
    e = Math.sqrt(e / block.length);
    const speech = e > Math.max(this.floor * 3, 0.009);
    if (!this.buf) {
      this.floor += (e - this.floor) * (e < this.floor ? 0.2 : 0.01);
      this.pre.push(block); if (this.pre.length > 12) this.pre.shift();
      this.loud = speech ? this.loud + 1 : 0;
      if (this.loud >= 3) { this.buf = [...this.pre]; this.pre = []; this.quiet = 0; this.voiced = 3; }
    } else {
      this.buf.push(block);
      if (speech) { this.quiet = 0; this.voiced++; } else this.quiet++;
      if (this.quiet > 16 || this.buf.length > 900) { // ~0.55 s of silence, or 29 s
        const out = this.buf, ok = this.voiced >= 7;
        this.buf = null; this.loud = 0; this.floor = Math.min(this.floor, 0.02);
        if (ok) { const pcm = new Float32Array(out.length * block.length); out.forEach((b, i) => pcm.set(b, i * block.length)); this.cb(pcm); }
      }
    }
    return Math.min(1, e * 9);
  }
}
