import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { PitchDetector, midiToHz } from '../app/js/pitch.js';
import { scoreNotes, percentOk, mainProblem, estimateDelay, pitchDiff } from '../app/js/scoring.js';

const song = JSON.parse(readFileSync(new URL('../app/songs/noite-feliz.json', import.meta.url)));
const tone = (hz, rate, n, amps, noise = 0) => Float32Array.from({ length: n }, (_, i) =>
  amps.reduce((s, a, k) => s + a * Math.sin(2 * Math.PI * hz * (k + 1) * i / rate + k), 0) * 0.1 + noise * (Math.random() - .5));

for (const rate of [16000, 44100, 48000]) {
  test(`acerta a nota do Fá grave ao Ré agudo (${rate} Hz)`, () => {
    const det = new PitchDetector(rate);
    for (let midi = 40; midi <= 77; midi++) for (const off of [-.3, 0, .3]) {
      for (const amps of [[1, .6, .4, .2], [.15, 1, .7, .5, .3]]) { // a segunda imita mic de celular, que perde o grave
        const r = det.analyse(tone(midiToHz(midi + off), rate, det.size, amps, 0.01));
        assert.ok(r.midi !== null && Math.abs(r.midi - midi - off) < 0.1, `midi ${midi + off}: ouviu ${r.midi}`);
      }
    }
  });
}
test('silêncio e ruído não viram nota', () => {
  const det = new PitchDetector(48000);
  assert.equal(det.analyse(new Float32Array(det.size)).midi, null);
  assert.equal(det.analyse(tone(100, 48000, det.size, [0], 0.3)).midi, null);
});
test('a música está inteira: vozes contínuas, do mesmo tamanho e cortadas nas frases', () => {
  const end = song.phrases.at(-1).to;
  for (const v of song.voices) {
    let b = 0;
    for (const n of v.notes) { assert.equal(n.beat, b); b += n.dur; }
    assert.equal(b, end);
    for (const p of song.phrases) assert.ok(v.notes.some((n) => n.beat === p.from));
  }
});

const opts = { bpm: song.bpm, tol: .4, anyOctave: true };
const sing = (notes, off, delayBeats = 0) => {
  const out = [];
  for (let b = 0; b < 72; b += .03) {
    const n = notes.find((x) => b - delayBeats >= x.beat && b - delayBeats < x.beat + x.dur);
    out.push({ beat: b, midi: n ? n.midi + off : null });
  }
  return out;
};
test('afinado, baixo, alto, oitava e calado', () => {
  for (const { notes } of song.voices) {
    const run = (off) => scoreNotes(notes, sing(notes, off), opts);
    assert.equal(percentOk(run(.2)), 100);
    assert.equal(percentOk(run(-12)), 100);
    assert.equal(mainProblem(run(-.8)), 'baixo');
    assert.equal(mainProblem(run(.8)), 'alto');
    assert.equal(mainProblem(scoreNotes(notes, [], opts)), 'mudo');
  }
  assert.equal(pitchDiff(48, 60, false), -12);
});
test('descobre o atraso do aparelho', () => {
  const { notes } = song.voices[0];
  const d = estimateDelay(notes, sing(notes, 0, 0.25 * song.bpm / 60), opts);
  assert.ok(Math.abs(d - .25) <= .03, `estimou ${d}`);
});
