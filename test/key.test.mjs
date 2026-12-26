import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { KEYS, baseId, keyId, keyName, tooHigh, tooLow, withKey } from '../app/js/key.js';
import { gapId } from '../app/js/stanzas.js';

const song = JSON.parse(readFileSync(new URL('../app/songs/noite-feliz.json', import.meta.url)));
const midis = (s) => s.voices.flatMap((v) => v.notes.map((n) => n.midi));

test('sobe e desce todas as vozes, sem mexer no tempo nem na original', () => {
  const before = midis(song);
  const up = withKey(song, 2);
  assert.deepEqual(midis(up), before.map((m) => m + 2));
  assert.deepEqual(up.phrases, song.phrases);
  assert.deepEqual(midis(song), before);
});
test('mudar o tom várias vezes não acumula', () => {
  const back = withKey(withKey(withKey(song, 5), -3), 0);
  assert.deepEqual(midis(back), midis(song));
});
test('o id muda com o tom, volta no original e convive com a pausa', () => {
  assert.equal(keyId('noite-feliz', -2), 'noite-feliz-t-2');
  assert.equal(keyId('noite-feliz-t-2', 3), 'noite-feliz-t3');
  assert.equal(keyId('noite-feliz-t3', 0), 'noite-feliz');
  assert.equal(gapId('minha-a-t-2', 3), 'minha-a-p3-t-2');
  assert.equal(gapId('minha-a-p3-t-2', 1), 'minha-a-p1-t-2');
  assert.equal(keyId('minha-a-p1-t-2', 1), 'minha-a-p1-t1');
  assert.equal(baseId('minha-a-p1-t-2'), 'minha-a');
});
test('nomes dos tons e aviso de grave demais', () => {
  assert.deepEqual([0, 1, -2, 3, -4].map(keyName), ['Original', '½ tom acima', '1 tom abaixo', '1½ tom acima', '2 tons abaixo']);
  assert.equal(tooLow(song), false);
  assert.equal(tooLow(withKey(song, -30)), true);
  assert.equal(tooHigh(song), false);
  assert.equal(tooHigh(withKey(song, 12)), true);
  assert.deepEqual([KEYS.length, KEYS[0], KEYS.at(-1), keyName(12)], [25, 12, -12, '6 tons acima']);
});
