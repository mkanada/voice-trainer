import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { findStanzas, gapId, withGap } from '../app/js/stanzas.js';

const one = JSON.parse(readFileSync(new URL('../app/songs/noite-feliz.json', import.meta.url)));
const len = one.phrases.at(-1).to;
// Três estrofes sem marcação, como nas músicas importadas antes desta opção.
const old = {
  ...one, id: 'minha-a', phrases: [0, 1, 2].flatMap((k) => one.phrases.map((p) => ({ from: p.from + k * len, to: p.to + k * len }))),
  voices: one.voices.map((v) => ({ ...v, notes: [0, 1, 2].flatMap((k) => v.notes.map((n) => ({ ...n, beat: n.beat + k * len }))) })),
};
test('acha as estrofes de música antiga; uma estrofe só não tem pausa', () => {
  assert.deepEqual(findStanzas(old), [len, 2 * len]);
  assert.deepEqual(findStanzas(one), []);
  const ending = structuredClone(old);
  for (const v of ending.voices) v.notes.at(-1).midi += 5; // final diferente na última
  assert.deepEqual(findStanzas(ending), [len, 2 * len]);
});
test('a pausa entra só entre as estrofes e fica fora dos trechos', () => {
  const s = withGap(old, 2);
  assert.deepEqual(s.stanzas, [len + 2, 2 * len + 4]);
  const { notes } = s.voices[0], n = one.voices[0].notes.length;
  assert.equal(notes[n - 1].beat, old.voices[0].notes[n - 1].beat);
  assert.equal(notes[n].beat, len + 2);
  assert.equal(notes[n].beat - notes[n - 1].beat - notes[n - 1].dur, 2);
  assert.equal(s.phrases[5].to, len);
  assert.equal(s.phrases[6].from, len + 2);
  assert.equal(s.phrases.at(-1).to, 3 * len + 4);
  assert.equal(old.voices[0].notes[n].beat, len); // não mexe na original
});
test('mudar a pausa várias vezes não acumula', () => {
  const back = withGap(withGap(withGap(old, 3), 1), 0);
  assert.deepEqual(back.voices, old.voices);
  assert.deepEqual(back.phrases, old.phrases);
  assert.equal(gapId(gapId('minha-a', 3), 1), 'minha-a-p1');
});
