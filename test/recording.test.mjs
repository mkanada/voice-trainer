import test from 'node:test';
import assert from 'node:assert/strict';
import { Take, PRE, autoGain, songStart } from '../app/js/recording.js';

test('cada bloco cai no instante certo, mesmo com bloco perdido', () => {
  const rate = 48000, t = new Take(rate, 10, 1);
  const block = new Float32Array(1024).fill(.5);
  const at = (s) => Math.round((PRE + s) * rate);
  for (const s of [0, .5]) t.write(block, 10 + s + 1024 / rate); // nada entre os dois
  for (const s of [0, .5]) { assert.equal(t.pcm[at(s) - 2], 0); assert.ok(t.pcm[at(s) + 2] > 16000); assert.ok(t.pcm[at(s) + 1021] > 16000); assert.equal(t.pcm[at(s) + 1026], 0); }
  t.write(block, 9.0); t.write(block, 10 - PRE + 500 / rate); t.write(block, 50); // fora ou na borda: não quebra
  assert.ok(t.pcm[0] > 16000);
});
test('volume automático iguala gravação fraca e forte sem estourar', () => {
  const make = (a) => Int16Array.from({ length: 96000 }, (_, i) => (i < 48000 ? 0 : a * Math.sin(i * .05)));
  const level = (a) => a * autoGain(make(a), 48000);
  assert.ok(Math.abs(level(800) / level(16000) - 1) < .05);
  assert.ok(level(30000) <= 32767 * .91);
  assert.equal(autoGain(new Int16Array(48000), 48000), 1);
});
test('ajuste soma ao atraso do aparelho', () => assert.ok(Math.abs(songStart({ delay: .1, nudge: -.02 }) - PRE - .08) < 1e-9));
