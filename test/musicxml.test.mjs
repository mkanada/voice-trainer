import test from 'node:test';
import assert from 'node:assert/strict';
import { deflateRawSync } from 'node:zlib';
import { ScoreError, buildSong, openScore, parseXml, playOrder, readScore } from '../app/js/musicxml.js';

// Partitura mínima: n('C4', 1, 'Noi-') = nota, duração em semínimas, sílaba; opções: voz, acorde, ligadura.
const n = (p, d, text, { v = 1, chord, tie, verse = 1, more = '' } = {}) => {
  const [, step, alt, oct] = /^([A-G])([#b]?)(\d)$/.exec(p);
  const syl = text && (text.endsWith('-') ? 'begin' : 'end');
  return `<note>${chord ? '<chord/>' : ''}<pitch><step>${step}</step>${alt ? `<alter>${alt === '#' ? 1 : -1}</alter>` : ''}<octave>${oct}</octave></pitch><duration>${d * 4}</duration>`
    + `${(tie ?? []).map((t) => `<tie type="${t}"/>`).join('')}<voice>${v}</voice>${text ? `<lyric number="${verse}"><syllabic>${syl}</syllabic><text>${text.replace(/-$/, '')}</text></lyric>` : ''}${more}</note>`;
};
const rest = (d, v = 1) => `<note><rest/><duration>${d * 4}</duration><voice>${v}</voice></note>`;
const back = (d) => `<backup><duration>${d * 4}</duration></backup>`;
const lyric = (verse, text) => `<lyric number="${verse}"><syllabic>single</syllabic><text>${text}</text></lyric>`;
const bar = (inner) => `<barline>${inner}</barline>`;
const again = bar('<repeat direction="backward"/>');
const score = (parts, head = '') => `<?xml version="1.0"?><!DOCTYPE score-partwise PUBLIC "a" "b"><score-partwise version="4.0">${head}<part-list>${
  parts.map(([name], i) => `<score-part id="P${i}"><part-name>${name}</part-name></score-part>`).join('')}</part-list>${
  parts.map(([, ...ms], i) => `<part id="P${i}">${ms.map((m, k) => `<measure number="${k + 1}">${k ? '' : '<attributes><divisions>4</divisions><time><beats>4</beats><beat-type>4</beat-type></time></attributes><sound tempo="100"/>'}${m}</measure>`).join('')}</part>`).join('')}</score-partwise>`;
const build = (s, use = s.lines) => buildSong(s, { id: 'x', title: s.title, credit: s.credit, bpm: s.bpm, voices: use.map((line) => ({ line, name: line.name })) });
const show = (v) => v.notes.map((x) => `${x.beat}:${x.midi}:${x.text}`).join(' ');

test('lê XML com entidades, comentários e CDATA; recusa arquivo cortado', () => {
  const r = parseXml('<?xml version="1.0"?><a x="1 &gt; 0"><!-- <b> --><b>Jos&#233; &amp; <![CDATA[<cia>]]></b><c/></a>');
  assert.equal(r.kids[0].attrs.x, '1 > 0');
  assert.equal(r.kids[0].kids[0].text, 'José & <cia>');
  assert.throws(() => parseXml('<a><b></a>'), ScoreError);
  assert.throws(() => parseXml('<a><b>'), ScoreError);
  assert.throws(() => readScore('<html></html>'), /não é uma partitura/);
});
test('quatro partes: nomes, título, velocidade, sílabas e ligadura', () => {
  const s = readScore(score([
    ['Soprano', n('C5', 2, 'Noi-') + n('D5', 2, 'te'), n('E5', 4, 'feliz', { tie: ['start'] }), n('E5', 1, '', { tie: ['stop'] }) + n('F#5', 3)],
    ['Contralto', n('E4', 4, 'Ah'), n('E4', 4, 'ah'), n('E4', 4, 'ah')],
    ['Tenor', n('G3', 4, 'Ah'), n('G3', 4, 'ah'), n('G3', 4, 'ah')],
    ['Baixo', n('C3', 4, 'Ah'), n('C3', 4, 'ah'), n('Bb2', 4, 'ah')],
  ], '<work><work-title>Teste &amp; cia</work-title></work><identification><creator type="composer">Fulano</creator></identification>'));
  assert.deepEqual([s.title, s.credit, s.bpm, s.beatsPerBar], ['Teste & cia', 'Fulano', 100, 4]);
  const song = build(s);
  assert.deepEqual(song.voices.map((v) => v.id), ['soprano', 'contralto', 'tenor', 'baixo']);
  assert.equal(show(song.voices[0]), '0:72:Noi- 2:74:te 4:76:feliz 9:78:~');
  assert.equal(song.voices[0].notes[2].dur, 5);
  assert.equal(song.voices[3].notes[2].midi, 46);
  assert.equal(song.phrases.at(-1).to, 12);
  assert.deepEqual(s.warnings, []);
});
test('duas vozes por pauta: em acordes ou em vozes separadas, com a letra só em cima', () => {
  const s = readScore(score([
    ['', n('C5', 2, 'San-') + n('E4', 2, '', { chord: true }) + n('D5', 2, 'to') + n('F4', 2, '', { chord: true })],
    ['', n('G3', 2) + n('G3', 2) + back(4) + n('C3', 4, '', { v: 2 })],
  ]));
  assert.deepEqual(s.lines.map((l) => l.name), ['Soprano', 'Contralto', 'Tenor', 'Baixo']);
  assert.deepEqual(build(s).voices.map(show), ['0:72:San- 2:74:to', '0:64:San- 2:65:to', '0:55:San- 2:55:to', '0:48:Santo']);
});
test('uníssono vai para as duas vozes; com pausa escrita, só uma canta', () => {
  const two = n('C5', 4, 'a') + back(4) + n('E4', 4, '', { v: 2 });
  const s = readScore(score([['', two, n('D5', 4, 'b'), n('E5', 4, 'c') + back(4) + rest(4, 2)]]));
  assert.deepEqual(build(s).voices.map(show), ['0:72:a 4:74:b 8:76:c', '0:64:a 4:74:b']);
  const chords = readScore(score([['', n('C5', 4, 'a') + n('E4', 4, '', { chord: true }), n('D5', 4, 'b'), n('E5', 4, 'c') + back(4) + rest(4, 2)]]));
  assert.deepEqual(build(chords).voices.map(show), build(s).voices.map(show));
});
test('repetição: cada passagem canta a sua estrofe e o coro repete a letra', () => {
  const m1 = n('C5', 4, 'um', { more: lyric(2, 'dois') });
  const s = readScore(score([['Soprano', m1, n('D5', 4, 'coro') + again, n('E5', 4, 'fim')]]));
  assert.equal(show(build(s).voices[0]), '0:72:um 4:74:coro 8:72:dois 12:74:coro 16:76:fim');
  assert.deepEqual(build(s).stanzas, [8]);
  // Só o coro repetido, com a mesma letra, não é outra estrofe; sem letra nenhuma, toda volta conta.
  assert.deepEqual(build(readScore(score([['Soprano', n('C5', 4, 'um') + again, n('E5', 4, 'fim')]]))).stanzas, []);
  assert.deepEqual(build(readScore(score([['Soprano', n('C5', 4) + again, n('E5', 4)]]))).stanzas, [4]);
});
test('ordem dos compassos: casas, casas em dois lugares, D.C., D.S. e Coda', () => {
  const order = (...m) => playOrder(m).join(' ');
  const e = (start, x = {}) => ({ endingStart: start, endingStop: true, ...x });
  assert.equal(order({}, { back: 2 }, {}, { back: 3 }), '0 1 0 1 2 3 2 3 2 3');
  assert.equal(order({}, { forward: true }, e([1], { back: 2 }), e([2]), {}), '0 1 2 1 3 4');
  assert.equal(order({}, e([1, 2], { back: 2 }), e([3]), {}, { back: 2 }), '0 1 0 1 0 2 3 4 3 4');
  assert.equal(order({}, e([1], { back: 2 }), e([2, 3]), {}, e([2], { back: 2 }), e([3])), '0 1 0 2 3 4 0 2 3 5');
  assert.equal(order({}, e([2]), {}, e([2])), '0 1 2 3');
  assert.equal(order({}, { fine: true }, { dacapo: true }), '0 1 2 0 1');
  assert.equal(order({}, e([1], { back: 2 }), e([2]), { dacapo: true }), '0 1 0 2 3 0 2 3');
  assert.equal(order({}, { segno: true }, { tocoda: true }, { dalsegno: true }, { coda: true }, {}), '0 1 2 3 1 2 4 5');
  assert.ok(order(...Array.from({ length: 400 }, () => ({ back: 99 }))).split(' ').length <= 3000);
});
test('introdução instrumental, piano e nota de enfeite ficam de fora', () => {
  const s = readScore(score([
    ['Voz', rest(4), rest(4), n('C5', 4, 'Oi').replace('<note>', `<note><grace/><pitch><step>D</step><octave>5</octave></pitch></note><note>`), n('D5', 4, 'tu')],
    ['Piano', ...Array(4).fill(n('C3', 4) + n('G3', 4, '', { chord: true }))],
  ]));
  assert.deepEqual(s.lines.map((l) => l.name), ['Voz', '', '']);
  assert.equal(show(build(s, [s.lines[0]]).voices[0]), '0:72:Oi 4:74:tu');
  assert.ok(s.warnings.some((w) => w.includes('introdução')));
});
test('tenor escrito uma oitava acima é abaixado, com aviso; sem letra e sem velocidade também avisam', () => {
  const s = readScore(score([['Tenor', n('C5', 4), n('D5', 4)]]).replace('<sound tempo="100"/>', ''));
  assert.deepEqual(s.lines[0].notes.map((x) => x.midi), [60, 62]);
  assert.equal(s.warnings.length, 3);
  assert.equal(s.bpm, 88);
});
test('nomes juntos em uma pauta e hífen que é da escrita', () => {
  const chord = (a, b, t) => n(a, 2, t) + n(b, 2, '', { chord: true });
  const s = readScore(score([['Soprano e Contralto', chord('C5', 'E4', 'dá-').replace('begin', 'end').replace('dá', 'dá-') + chord('D5', 'F4', 'Lhe')], ['T/B', chord('G3', 'C3') + chord('A3', 'D3')]]));
  assert.deepEqual(s.lines.map((l) => l.name), ['Soprano', 'Contralto', 'Tenor', 'Baixo']);
  assert.equal(s.lines[0].notes[0].text, 'dá--'); // o app tira um hífen e junta: "dá-Lhe"
});
test('trechos: cobrem tudo, têm tamanho razoável e cortam na pontuação', () => {
  const line = ['Lá', 'vem', 'o', 'sol,', 'lá', 'vem', 'o', 'mar', 'e', 'o', 'céu', 'azul.'];
  const ms = Array.from({ length: 12 }, (_, i) => [0, 1, 2, 3].map((k) => n('C5', 1, line[(i * 4 + k) % 12])).join(''));
  const { phrases } = build(readScore(score([['Soprano', ...ms]])));
  assert.deepEqual(phrases, [[0, 12], [12, 24], [24, 36], [36, 48]].map(([from, to]) => ({ from, to })));
});
test('abre .mxl (comprimido ou não), UTF-16 e explica o arquivo do MuseScore', async () => {
  const xml = score([['Soprano', n('C5', 4, 'Só')]]);
  const zip = (files) => {
    const parts = [], dir = [];
    let at = 0;
    for (const [name, text, pack] of files) {
      const id = Buffer.from(name), raw = Buffer.from(text), data = pack ? deflateRawSync(raw) : raw;
      const h = Buffer.alloc(30), c = Buffer.alloc(46);
      h.writeUInt32LE(0x04034b50, 0); h.writeUInt16LE(pack ? 8 : 0, 8); h.writeUInt32LE(data.length, 18); h.writeUInt32LE(raw.length, 22); h.writeUInt16LE(id.length, 26);
      c.writeUInt32LE(0x02014b50, 0); c.writeUInt16LE(pack ? 8 : 0, 10); c.writeUInt32LE(data.length, 20); c.writeUInt32LE(raw.length, 24); c.writeUInt16LE(id.length, 28); c.writeUInt32LE(at, 42);
      parts.push(h, id, data); dir.push(c, id); at += 30 + id.length + data.length;
    }
    const d = Buffer.concat(dir), e = Buffer.alloc(22);
    e.writeUInt32LE(0x06054b50, 0); e.writeUInt16LE(files.length, 10); e.writeUInt32LE(d.length, 12); e.writeUInt32LE(at, 16);
    return Buffer.concat([...parts, d, e]);
  };
  const box = '<container><rootfiles><rootfile full-path="musica.xml"/></rootfiles></container>';
  for (const pack of [true, false]) assert.equal(await openScore(zip([['META-INF/container.xml', box, pack], ['outra.xml', '<x/>', pack], ['musica.xml', xml, pack]])), xml);
  assert.equal(await openScore(Buffer.from(`\ufeff${xml}`, 'utf16le')), xml);
  await assert.rejects(openScore(zip([['a.mscx', '<x/>', true]])), /Exportar/);
  await assert.rejects(openScore(zip([['a.txt', 'x', true]])), ScoreError);
  await assert.rejects(openScore(Buffer.from('PK\u0003\u0004 cortado')), ScoreError);
});
test('batida: 6/8 vale tempo e meio, contada depois do compasso incompleto do início', () => {
  const six = (ms) => score([['Soprano', ...ms]]).replace('<beats>4</beats><beat-type>4</beat-type>', '<beats>6</beats><beat-type>8</beat-type>');
  assert.deepEqual(build(readScore(six([n('C5', .5, 'O'), n('D5', 1.5, 'a') + n('D5', 1.5, 'b'), n('E5', 3, 'c')]))).pulse, { unit: 1.5, phase: .5 });
  assert.deepEqual(build(readScore(six([n('D5', 3, 'a'), n('E5', 3, 'c')]))).pulse, { unit: 1.5, phase: 0 });
  assert.deepEqual(build(readScore(score([['Soprano', n('C5', 1, 'O'), n('D5', 4, 'a')]]))).pulse, { unit: 1, phase: 0 });
});
