import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { openBank, RATE } from '../app/js/bank.js';
import { PitchDetector } from '../app/js/pitch.js';
import { families } from '../app/js/sound.js';

const file = await readFile(new URL('../app/sf/TimGM6mb.sf2', import.meta.url));
const bank = await openBank(file.buffer.slice(file.byteOffset, file.byteOffset + file.byteLength));

/** Nota ouvida pelo detector do app, no meio do trecho. */
function heard(data) {
  const detector = new PitchDetector(RATE);
  const found = [];
  for (let i = 0; i + 1024 <= data.length; i += 1024) {
    const { hz } = detector.push(data.subarray(i, i + 1024));
    if (hz && i > RATE * 0.1) found.push(69 + 12 * Math.log2(hz / 440));
  }
  return found.sort((a, b) => a - b)[found.length >> 1];
}

test('a soundfont do app tem os 128 instrumentos, sem os kits de bateria', () => {
  assert.equal(bank.instruments.length, 128);
  assert.equal(new Set(bank.instruments.map((i) => i.id)).size, 128);
  assert.equal(families(bank.instruments).length, 16);
  assert.equal(bank.find('sf:9:9:9'), bank.instruments[0]);
});

test('os instrumentos soam na nota pedida e com volume parecido', () => {
  for (const program of [0, 19, 24, 40, 52, 57, 71, 73]) {
    const data = bank.render(`sf:0:0:${program}`, 64, 1);
    assert.ok(Math.abs(heard(data) - 64) < 0.2, `programa ${program}: ${heard(data)}`);
    const peak = data.reduce((m, v) => Math.max(m, Math.abs(v)), 0);
    assert.ok(peak > 0.3 && peak < 2, `programa ${program}: pico ${peak}`);
  }
});
