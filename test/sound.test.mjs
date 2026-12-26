import test from 'node:test';
import assert from 'node:assert/strict';
import { TIMBRES, gainOf, timbreOf } from '../app/js/sound.js';

test('timbre desconhecido cai no padrão e o volume sobe sempre', () => {
  assert.equal(timbreOf('piano').name, 'Piano');
  assert.equal(timbreOf('nada'), TIMBRES[0]);
  assert.equal(gainOf(.5), 1);
  assert.equal(gainOf(1), 4);
});
