class Mic extends AudioWorkletProcessor {
  buf = new Float32Array(512); n = 0;
  process([input]) {
    for (const v of input[0] ?? []) { this.buf[this.n++] = v; if (this.n === 512) { this.port.postMessage(this.buf); this.buf = new Float32Array(512); this.n = 0; } }
    return true;
  }
}
registerProcessor('mic', Mic);
