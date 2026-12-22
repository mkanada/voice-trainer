// Gravação de uma voz, com cada amostra no seu instante exato. Código puro.
export const PRE = 0.2;   // segundos guardados antes do início da música
export const TAIL = 0.6;  // e depois do fim

export class Take {
  /** t0 = instante (relógio de áudio) em que a música começa; seconds = duração da música. */
  constructor(rate, t0, seconds) {
    this.rate = rate;
    this.start = t0 - PRE;
    this.pcm = new Int16Array(Math.ceil((PRE + seconds + TAIL) * rate));
  }
  /** endTime = instante da última amostra do bloco. Usa o relógio, não a ordem: um bloco perdido não desloca o resto. */
  write(data, endTime) {
    const at = Math.round((endTime - this.start) * this.rate) - data.length;
    for (let i = Math.max(0, -at); i < data.length && at + i < this.pcm.length; i++) {
      this.pcm[at + i] = Math.max(-1, Math.min(1, data[i])) * 32767;
    }
  }
}

/** Volume que deixa gravações fortes e fracas parecidas, medido só onde há voz. */
export function autoGain(pcm, rate) {
  const block = Math.round(rate * 0.05);
  const levels = [];
  let peak = 1;
  for (let i = 0; i + block <= pcm.length; i += block) {
    let sum = 0;
    for (let j = i; j < i + block; j++) { const v = pcm[j]; sum += v * v; if (v > peak) peak = v; else if (-v > peak) peak = -v; }
    levels.push(Math.sqrt(sum / block) / 32768);
  }
  const top = Math.max(0, ...levels);
  const voiced = levels.filter((l) => l > top * 0.2);
  if (top < 0.001 || !voiced.length) return 1;
  const rms = Math.sqrt(voiced.reduce((s, l) => s + l * l, 0) / voiced.length);
  return Math.min(0.12 / rms, 0.9 / (peak / 32768), 30);
}

/** Onde começa a música dentro da gravação (s): margem + atraso do aparelho + ajuste. */
export const songStart = (take) => PRE + take.delay + take.nudge;
