import test from 'node:test';
import assert from 'node:assert/strict';
import { Turns, findPulse, glow, pulses } from '../app/js/pulse.js';
import { withGap } from '../app/js/stanzas.js';

const song = (beats, more = {}) => ({ phrases: [{ from: 0, to: 12 }], voices: [{ id: 'a', notes: beats.map((beat) => ({ beat, dur: 1, midi: 60, text: 'a' })) }], ...more });

test('batida simples: três na contagem e uma por tempo', () => {
  assert.deepEqual(pulses(song([0, 1, 2]), 0, 4, 3), { lead: [-3, -2, -1], inside: [0, 1, 2, 3] });
  assert.deepEqual(pulses(song([0, 1, 2]), 4, 6, 3), { lead: [1, 2, 3], inside: [4, 5] });
});
test('entrada de meio tempo: a batida cai nas notas, não entre elas', () => {
  const s = song([0, .5, 1.5, 2.5, 3.5]);
  assert.deepEqual(findPulse(s), { unit: 1, phase: .5 });
  assert.deepEqual(pulses(s, 0, 3, 3), { lead: [-2.5, -1.5, -.5], inside: [.5, 1.5, 2.5] });
});
test('6/8: a batida vale tempo e meio e recomeça depois da pausa entre estrofes', () => {
  const s = withGap(song([0, 3, 6, 9], { pulse: { unit: 1.5, phase: 0 }, stanzas: [6], gap: 0 }), 2);
  assert.deepEqual(pulses(s, 0, 11, 2), { lead: [-3, -1.5], inside: [0, 1.5, 3, 4.5, 6, 7.5, 8, 9.5] });
  assert.deepEqual(pulses(s, 8, 11, 2).lead, [5, 6.5]);
});
test('luz: forte na batida, apagada antes dela e um pouco depois', () => {
  assert.equal(glow([0, 1], -1, 60), 0);
  assert.equal(glow([0, 1], 1, 60), 1);
  assert.equal(glow([0, 1], .5, 60), 0);
});
test('ouvir e repetir: repete uma vez o trecho ruim, fica com a melhor tentativa e pula trecho sem notas', () => {
  const t = new Turns([{ from: 0, to: 4 }, { from: 4, to: 8 }, { from: 8, to: 12 }], [{ beat: 0 }, { beat: 9 }]);
  const r = (ok) => [{ note: { dur: ok }, state: 'ok' }, { note: { dur: 100 - ok }, state: 'baixo' }];
  assert.equal(t.list.length, 2);
  assert.deepEqual(t.grade(r(50), ['a']), { pct: 50, next: 'repeat' });
  assert.deepEqual(t.grade(r(20), ['b']), { pct: 20, next: 'next' });
  t.back();
  assert.equal(t.now.from, 0);
  assert.deepEqual(t.grade(r(40), ['d']), { pct: 40, next: 'next' });
  assert.equal(t.now.from, 8);
  assert.deepEqual(t.grade(r(90), ['c']), { pct: 90, next: 'end' });
  assert.deepEqual(t.frames, ['a', 'c']);
});
