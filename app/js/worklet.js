// Só junta amostras do microfone e entrega em blocos; a análise fica fora da linha de áudio.
class Capture extends AudioWorkletProcessor {
  constructor() { super(); this.block = new Float32Array(1024); this.n = 0; }
  process(inputs) {
    const ch = inputs[0][0];
    if (!ch) return true;
    for (let i = 0; i < ch.length; i++) {
      this.block[this.n++] = ch[i];
      if (this.n === this.block.length) {
        this.port.postMessage({ time: currentTime + (i + 1) / sampleRate, data: this.block.slice() });
        this.n = 0;
      }
    }
    return true;
  }
}
registerProcessor('capture', Capture);
