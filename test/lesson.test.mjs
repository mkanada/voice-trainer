import test from 'node:test';
import assert from 'node:assert/strict';
import { LESSONS, NoteFinder, TargetHold } from '../app/js/lesson.js';

const DT = 1024 / 48000;
const feed = (o, f, sec, t = 0) => { let r; for (let i = 0; i < sec / DT; i++) { r = o.update(f(t + i * DT), t + i * DT); if (r.found != null || r.done) break; } return r; };
const opt = { hold: 1.2, tol: .6 };

test('acha a nota de quem segura, mesmo com vibrato, e não a de quem desliza ou cala', () => {
  assert.equal(feed(new NoteFinder(), (t) => 52.2 + .3 * Math.sin(35 * t), 3).found, 52);
  assert.equal(feed(new NoteFinder(), (t) => 50 + 4 * t, 3).found, null);
  assert.equal(feed(new NoteFinder(), () => null, 3).found, null);
});
test('alvo: acerta, orienta para o lado certo e aceita vibrato', () => {
  assert.ok(feed(new TargetHold(55, opt), (t) => 55.2 + .4 * Math.sin(35 * t), 3).done);
  const low = feed(new TargetHold(55, opt), () => 52, 3);
  assert.ok(!low.done && low.state === 'baixo');
  assert.equal(feed(new TargetHold(55, opt), () => 58, 3).state, 'alto');
  assert.equal(feed(new TargetHold(55, opt), () => null, 3).state, 'mudo');
  assert.ok(feed(new TargetHold(55, opt), () => 43, 3).done, 'oitava abaixo vale');
});
test('subir passando do alvo continua dizendo para descer', () => {
  for (const d of [1, 4, 6, 8]) assert.equal(feed(new TargetHold(55, opt), () => 55 + d, 1).state, 'alto');
});
test('uma escapada não zera o que já foi feito', () => {
  const h = new TargetHold(55, opt);
  feed(h, () => 55, .8);
  const before = h.progress;
  feed(h, () => 57, .3, .8);
  assert.ok(h.progress > before * .6 && h.progress < before + .15);
});
test('toda lição tem passos possíveis de cantar', () => {
  for (const l of LESSONS) for (const s of l.steps()) assert.ok(s.find || s.targets.every((t) => t >= -3 && t <= 5));
});
