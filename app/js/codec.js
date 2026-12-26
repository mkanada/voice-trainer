// Compressão da voz para o envio (IMA ADPCM, 4 bits por amostra). Código puro.
// Escolhida por funcionar igual em qualquer navegador e devolver exatamente o mesmo número de amostras:
// MP3, AAC e Opus acrescentam um pequeno atraso, diferente em cada aparelho, que atrapalharia a sincronia.
const STEPS = [7, 8, 9, 10, 11, 12, 13, 14, 16, 17, 19, 21, 23, 25, 28, 31, 34, 37, 41, 45, 50, 55, 60, 66, 73, 80, 88, 97, 107, 118, 130, 143, 157, 173, 190, 209, 230, 253, 279, 307, 337, 371, 408, 449, 494, 544, 598, 658, 724, 796, 876, 963, 1060, 1166, 1282, 1411, 1552, 1707, 1878, 2066, 2272, 2499, 2749, 3024, 3327, 3660, 4026, 4428, 4871, 5358, 5894, 6484, 7132, 7845, 8630, 9493, 10442, 11487, 12635, 13899, 15289, 16818, 18500, 20350, 22385, 24623, 27086, 29794, 32767];
const MOVE = [-1, -1, -1, -1, 2, 4, 6, 8];

class State {
  constructor() { this.value = 0; this.index = 0; }
  apply(code) {
    const step = STEPS[this.index];
    let d = step >> 3;
    if (code & 4) d += step;
    if (code & 2) d += step >> 1;
    if (code & 1) d += step >> 2;
    this.value = Math.max(-32768, Math.min(32767, this.value + (code & 8 ? -d : d)));
    this.index = Math.max(0, Math.min(88, this.index + MOVE[code & 7]));
    return this.value;
  }
}
export const CODEC = 'adpcm1';

export function compress(pcm) {
  const out = new Uint8Array(Math.ceil(pcm.length / 2));
  const s = new State();
  for (let i = 0; i < pcm.length; i++) {
    let d = pcm[i] - s.value;
    let step = STEPS[s.index];
    let code = 0;
    if (d < 0) { code = 8; d = -d; }
    if (d >= step) { code |= 4; d -= step; }
    step >>= 1;
    if (d >= step) { code |= 2; d -= step; }
    step >>= 1;
    if (d >= step) code |= 1;
    s.apply(code);
    out[i >> 1] |= i & 1 ? code << 4 : code;
  }
  return out;
}
export function expand(data, samples) {
  const pcm = new Int16Array(samples);
  const s = new State();
  for (let i = 0; i < samples; i++) pcm[i] = s.apply(i & 1 ? data[i >> 1] >> 4 : data[i >> 1] & 15);
  return pcm;
}
