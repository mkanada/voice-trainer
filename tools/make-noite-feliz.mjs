// Gera app/songs/noite-feliz.json, no formato de "pacote de música" do app.
// Melodia de F. X. Gruber (domínio público); harmonia simples escrita para teste.
import { writeFileSync } from 'node:fs';

// Cada frase: [sílaba, duração em tempos]. "-" no fim = a palavra continua; "~" = mesma sílaba, outra nota.
const phrases = [
  [['Noi-', 1.5], ['te', .5], ['fe-', 1], ['liz!', 3], ['Noi-', 1.5], ['te', .5], ['fe-', 1], ['liz!', 3]],
  [['Ó', 2], ['Se-', 1], ['nhor,', 3], ['Deus', 2], ['de a-', 1], ['mor,', 3]],
  [['Po-', 2], ['bre-', 1], ['zi-', 1.5], ['nho', .5], ['nas-', 1], ['ceu', 1.5], ['em', .5], ['Be-', 1], ['lém.', 3]],
  [['Eis', 2], ['na', 1], ['la-', 1.5], ['pa', .5], ['Je-', 1], ['sus,', 1.5], ['nos-', .5], ['so', 1], ['bem.', 3]],
  [['Dor-', 2], ['me em', 1], ['paz,', 1.5], ['ó', .5], ['Je-', 1], ['sus!', 3], ['~', 3]],
  [['Dor-', 1.5], ['me em', .5], ['paz,', 1], ['ó', 1.5], ['~', .5], ['Je-', 1], ['sus!', 6]],
];
const x2 = (a) => [...a, ...a];
const pitches = {
  soprano: [x2([65, 67, 65, 62]), [72, 72, 69, 70, 70, 65], ...x2([[67, 67, 70, 69, 67, 65, 67, 65, 62]]),
    [72, 72, 75, 72, 69, 70, 74], [70, 65, 62, 65, 63, 60, 58]],
  contralto: [x2([62, 63, 62, 58]), [63, 63, 63, 62, 62, 62], ...x2([[63, 63, 67, 65, 63, 62, 63, 62, 58]]),
    [63, 63, 69, 69, 63, 62, 65], [65, 62, 58, 63, 60, 57, 58]],
  tenor: [x2([58, 58, 58, 53]), [57, 57, 60, 58, 58, 58], ...x2([[58, 58, 58, 58, 58, 58, 58, 58, 53]]),
    [57, 57, 60, 60, 60, 58, 58], [58, 58, 53, 57, 57, 51, 50]],
  baixo: [x2([46, 46, 46, 46]), [53, 53, 53, 46, 46, 46], ...x2([[51, 51, 51, 51, 51, 46, 46, 46, 46]]),
    [53, 53, 53, 53, 53, 46, 46], [46, 46, 46, 53, 53, 41, 46]],
};
const names = { soprano: 'Soprano', contralto: 'Contralto', tenor: 'Tenor', baixo: 'Baixo' };
const hints = {
  soprano: 'Feminina, mais aguda', contralto: 'Feminina, mais grave',
  tenor: 'Masculina, mais aguda', baixo: 'Masculina, mais grave',
};

let beat = 0;
const outPhrases = phrases.map((p) => {
  const from = beat;
  beat += p.reduce((s, [, d]) => s + d, 0);
  return { from, to: beat };
});
const voices = Object.entries(pitches).map(([id, byPhrase]) => {
  let b = 0;
  const notes = phrases.flatMap((p, i) => {
    if (p.length !== byPhrase[i].length) throw new Error(`${id}, frase ${i + 1}: sílabas e notas não batem`);
    return p.map(([text, dur], j) => { const n = { beat: b, dur, midi: byPhrase[i][j], text }; b += dur; return n; });
  });
  return { id, name: names[id], hint: hints[id], notes };
});
const song = { format: 1, id: 'noite-feliz', title: 'Noite Feliz', credit: 'Franz Xaver Gruber', bpm: 88, beatsPerBar: 3, phrases: outPhrases, voices };
writeFileSync(new URL('../app/songs/noite-feliz.json', import.meta.url), JSON.stringify(song, null, 1));
console.log(`${song.title}: ${beat} tempos, ${voices.map((v) => `${v.name} ${v.notes.length} notas`).join(', ')}`);
