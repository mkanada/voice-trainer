// Detecção da altura de uma voz sozinha (algoritmo YIN). Código puro: roda no navegador e nos testes.
const MIN_HZ = 65;
const MAX_HZ = 1100;
const MIN_RMS = 0.003;

export const hzToMidi = (hz) => 69 + 12 * Math.log2(hz / 440);
export const midiToHz = (midi) => 440 * 2 ** ((midi - 69) / 12);

export class PitchDetector {
  constructor(sampleRate) {
    // Reduz a taxa de amostragem: a voz cantada não precisa de 48 kHz e o cálculo fica ~4x mais leve.
    this.step = Math.max(1, Math.floor(sampleRate / 22050));
    this.rate = sampleRate / this.step;
    this.tauMax = Math.ceil(this.rate / MIN_HZ);
    this.tauMin = Math.floor(this.rate / MAX_HZ);
    this.sumLen = Math.round(this.rate * 0.036);
    this.low = new Float32Array(this.sumLen + this.tauMax + 1);
    this.diff = new Float32Array(this.tauMax + 1);
    this.size = this.low.length * this.step + 4; // amostras necessárias por análise
    this.buffer = new Float32Array(this.size);
    this.windowSec = this.size / sampleRate;
  }

  /** Acrescenta amostras novas e analisa a janela mais recente. */
  push(chunk) {
    if (chunk.length >= this.size) this.buffer.set(chunk.subarray(chunk.length - this.size));
    else {
      this.buffer.copyWithin(0, chunk.length);
      this.buffer.set(chunk, this.size - chunk.length);
    }
    return this.analyse(this.buffer);
  }

  analyse(x) {
    const { step, low, diff, tauMax, tauMin, sumLen } = this;
    let energy = 0;
    for (let i = 0; i < low.length; i++) {
      const k = i * step;
      const v = step === 1 ? x[k + 2] : (x[k] + 4 * x[k + 1] + 6 * x[k + 2] + 4 * x[k + 3] + x[k + 4]) / 16;
      low[i] = v;
      energy += v * v;
    }
    const rms = Math.sqrt(energy / low.length);
    if (rms < MIN_RMS) return { hz: 0, midi: null, clarity: 0, rms };

    let running = 0;
    diff[0] = 1;
    for (let tau = 1; tau <= tauMax; tau++) {
      let d = 0;
      for (let i = 0; i < sumLen; i++) { const e = low[i] - low[i + tau]; d += e * e; }
      running += d;
      diff[tau] = running > 0 ? (d * tau) / running : 1;
    }
    let best = -1;
    for (let tau = tauMin; tau < tauMax; tau++) {
      if (diff[tau] < 0.15) {
        while (tau + 1 < tauMax && diff[tau + 1] < diff[tau]) tau++;
        best = tau;
        break;
      }
    }
    if (best < 0) {
      best = tauMin;
      for (let tau = tauMin; tau < tauMax; tau++) if (diff[tau] < diff[best]) best = tau;
      if (diff[best] > 0.3) return { hz: 0, midi: null, clarity: 1 - diff[best], rms };
    }
    const a = diff[best - 1], b = diff[best], c = diff[best + 1];
    const den = a - 2 * b + c;
    const shift = den > 0 ? Math.max(-1, Math.min(1, (a - c) / (2 * den))) : 0;
    const hz = this.rate / (best + shift);
    return { hz, midi: hzToMidi(hz), clarity: 1 - b, rms };
  }
}
