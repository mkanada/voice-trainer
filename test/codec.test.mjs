import test from 'node:test';
import assert from 'node:assert/strict';
import { compress, expand } from '../app/js/codec.js';

const voice = (hz, amp, n = 48000) => Int16Array.from({ length: n }, (_, i) => {
  const t = i / 48000, v = 2 * Math.PI * hz * (t + .0004 * Math.sin(35 * t));
  return amp * (Math.sin(v) + .5 * Math.sin(2 * v) + .3 * Math.sin(3 * v) + .15 * Math.sin(5 * v)) / 2;
});
test('voz comprimida fica 4 vezes menor, no mesmo tempo e com pouco ruído', () => {
  for (const hz of [90, 220, 600]) for (const amp of [400, 3000, 25000]) {
    const pcm = voice(hz, amp), data = compress(pcm), back = expand(data, pcm.length);
    assert.equal(data.length * 4, pcm.length * 2);
    let s = 0, e = 0;
    for (let i = 200; i < pcm.length; i++) { s += pcm[i] ** 2; e += (pcm[i] - back[i]) ** 2; }
    const db = 10 * Math.log10(s / e);
    assert.ok(db > 30, `${hz} Hz, volume ${amp}: só ${db.toFixed(0)} dB`);
  }
});
test('silêncio, número ímpar de amostras e som no máximo', () => {
  assert.ok(expand(compress(new Int16Array(999)), 999).every((v) => Math.abs(v) < 16));
  assert.equal(expand(compress(voice(200, 32000, 1001)), 1001).length, 1001);
  const hard = Int16Array.from({ length: 4800 }, (_, i) => (i % 200 < 100 ? 32767 : -32768));
  assert.equal(expand(compress(hard), 4800).length, 4800);
});
