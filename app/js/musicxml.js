// Lê partituras MusicXML (.musicxml, .xml ou .mxl) e monta a música no formato do app.
// Código puro, sem tela nem som. Caminho: openScore → readScore → buildSong.
import { withGap } from './stanzas.js';

const Q = 10080; // divisões internas de uma semínima: cabem fusas e quiálteras sem erro de arredondamento
const MAX_STEPS = 3000;

export class ScoreError extends Error {}

// ---------- arquivo ----------
/** Recebe os bytes do arquivo e devolve o texto XML. */
export async function openScore(buffer) {
  const bytes = new Uint8Array(buffer);
  if (bytes[0] !== 0x50 || bytes[1] !== 0x4b) return decode(bytes);
  const files = zipEntries(bytes);
  if ([...files.keys()].some((n) => n.endsWith('.mscx'))) throw new ScoreError('Este é o arquivo próprio do MuseScore. Abra-o no MuseScore, escolha Arquivo → Exportar → MusicXML e envie o arquivo exportado.');
  let name;
  if (files.has('META-INF/container.xml')) {
    const box = parseXml(decode(await unzip(bytes, files.get('META-INF/container.xml'))));
    name = all(box, 'rootfile')[0]?.attrs['full-path'];
  }
  if (!files.has(name)) name = [...files.keys()].find((n) => !n.startsWith('META-INF/') && /\.(musicxml|xml)$/i.test(n));
  if (!name) throw new ScoreError('Não encontrei uma partitura dentro deste arquivo.');
  return decode(await unzip(bytes, files.get(name)));
}
function decode(b) {
  const type = b[0] === 0xff && b[1] === 0xfe ? 'utf-16le' : b[0] === 0xfe && b[1] === 0xff ? 'utf-16be' : 'utf-8';
  return new TextDecoder(type).decode(b);
}
function zipEntries(b) {
  const v = new DataView(b.buffer, b.byteOffset, b.byteLength);
  const broken = new ScoreError('O arquivo está incompleto ou corrompido.');
  let end = b.length - 22;
  while (end >= 0 && v.getUint32(end, true) !== 0x06054b50) end--;
  if (end < 0) throw broken;
  const files = new Map();
  try {
    let p = v.getUint32(end + 16, true);
    for (let i = v.getUint16(end + 10, true); i > 0; i--) {
      if (v.getUint32(p, true) !== 0x02014b50) throw broken;
      const len = v.getUint16(p + 28, true);
      files.set(new TextDecoder().decode(b.subarray(p + 46, p + 46 + len)), { method: v.getUint16(p + 10, true), size: v.getUint32(p + 20, true), at: v.getUint32(p + 42, true) });
      p += 46 + len + v.getUint16(p + 30, true) + v.getUint16(p + 32, true);
    }
  } catch { throw broken; }
  return files;
}
async function unzip(b, { method, size, at }) {
  const v = new DataView(b.buffer, b.byteOffset, b.byteLength);
  const from = at + 30 + v.getUint16(at + 26, true) + v.getUint16(at + 28, true);
  const data = b.subarray(from, from + size);
  if (method === 0) return data;
  if (method !== 8) throw new ScoreError('Este arquivo usa uma compressão que o app não conhece. Exporte como MusicXML sem compressão.');
  try {
    return new Uint8Array(await new Response(new Blob([data]).stream().pipeThrough(new DecompressionStream('deflate-raw'))).arrayBuffer());
  } catch { throw new ScoreError('Não deu para abrir este arquivo. Exporte como MusicXML sem compressão (.musicxml).'); }
}

// ---------- XML ----------
const ENTITIES = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'" };
const unescape = (s) => s.replace(/&(#x[\da-f]+|#\d+|\w+);/gi, (m, e) => (e[0] !== '#' ? ENTITIES[e] ?? m : String.fromCodePoint(/^#x/i.test(e) ? parseInt(e.slice(2), 16) : Number(e.slice(1)))));

/** Leitor mínimo, igual no navegador e nos testes. Nó: { name, attrs, kids, text }. */
export function parseXml(source) {
  const src = source.replace(/<!DOCTYPE[^>[]*(\[[\s\S]*?\]\s*)?>/, '');
  const root = { name: '', attrs: {}, kids: [], text: '' };
  const stack = [root];
  const re = /<!--[\s\S]*?-->|<\?[\s\S]*?\?>|<!\[CDATA\[([\s\S]*?)\]\]>|<\/([^\s>]+)\s*>|<([^\s/>!?]+)((?:[^>"']|"[^"]*"|'[^']*')*?)(\/?)>|([^<]+)/g;
  for (const [, cdata, close, open, attrs, empty, text] of src.matchAll(re)) {
    const top = stack.at(-1);
    if (cdata !== undefined) top.text += cdata;
    else if (text !== undefined) top.text += unescape(text);
    else if (close) {
      if (top.name !== close) throw new ScoreError('O arquivo está incompleto ou corrompido.');
      stack.pop();
    } else if (open) {
      const node = { name: open, attrs: {}, kids: [], text: '' };
      for (const [, k, a, b] of attrs.matchAll(/([^\s=]+)\s*=\s*(?:"([^"]*)"|'([^']*)')/g)) node.attrs[k] = unescape(a ?? b);
      top.kids.push(node);
      if (!empty) stack.push(node);
    }
  }
  if (stack.length !== 1) throw new ScoreError('O arquivo está incompleto ou corrompido.');
  return root;
}
const kid = (n, name) => n?.kids.find((k) => k.name === name);
const kids = (n, name) => n.kids.filter((k) => k.name === name);
const textOf = (n, name) => kid(n, name)?.text.trim() ?? '';
const groupBy = (list, key) => { const m = new Map(); for (const x of list) { const k = key(x); m.has(k) ? m.get(k).push(x) : m.set(k, [x]); } return m; };
const all = (n, name) => n.kids.flatMap((k) => (k.name === name ? [k, ...all(k, name)] : all(k, name)));

// ---------- compassos ----------
const STEPS = { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 };
const UNITS = { whole: 4, half: 2, quarter: 1, eighth: 0.5, '16th': 0.25 };

function readLyrics(note) {
  const out = new Map();
  for (const l of kids(note, 'lyric')) {
    const texts = l.kids.filter((k) => k.name === 'text').map((k) => k.text.trim());
    let text = texts.join(' ').replace(/^\d+\s*[.)]\s*/, '').replace(/\s+/g, ' ').replace(/_+$/, '').trim();
    const goesOn = ['begin', 'middle'].includes(kids(l, 'syllabic').at(-1)?.text.trim());
    // Hífen numa sílaba que encerra a palavra é da escrita ("adorá-Lo"); nas outras, só marca a divisão.
    const hyphen = !goesOn && /\p{L}-$/u.test(text);
    text = text.replace(/-+$/, '') + (hyphen ? '--' : '');
    if (!text) continue;
    const number = Number(/\d+$/.exec(l.attrs.number ?? '1')?.[0] ?? 1);
    if (!out.has(number)) out.set(number, text + (goesOn ? '-' : ''));
  }
  return out;
}

function readPart(part, info, seen) {
  let div = 1, transpose = 0;
  return kids(part, 'measure').map((m, i) => {
    const mark = info[i] ??= {};
    const out = { notes: [], rests: [], len: 0, restLen: 0 };
    let now = 0, onset = 0, main = null;
    const sound = (s) => {
      const a = s.attrs;
      if (Number(a.tempo) > 0) seen.tempos.push(Number(a.tempo));
      for (const k of ['segno', 'coda', 'tocoda', 'dalsegno', 'dacapo', 'fine']) if (a[k] && a[k] !== 'no') mark[k] = true;
    };
    for (const e of m.kids) {
      const dur = () => Math.round((Number(textOf(e, 'duration')) * Q) / div) || 0;
      if (e.name === 'attributes') {
        div = Number(textOf(e, 'divisions')) || div;
        const time = kid(e, 'time');
        if (time && !seen.bar) {
          // Compasso composto (6/8, 9/8, 12/8): a batida vale três figuras, e não uma semínima.
          const count = Number(textOf(time, 'beats')), type = Number(textOf(time, 'beat-type'));
          seen.pulse = type >= 8 && count % 3 === 0 ? 12 / type : 1;
          seen.bar = (textOf(time, 'beats').split('+').reduce((s, b) => s + Number(b), 0) * 4) / Number(textOf(time, 'beat-type')) || null;
        }
        const t = kid(e, 'transpose');
        if (t) transpose = Number(textOf(t, 'chromatic')) + 12 * Number(textOf(t, 'octave-change'));
      } else if (e.name === 'backup') now -= dur();
      else if (e.name === 'forward') { now += dur(); out.len = Math.max(out.len, now); }
      else if (e.name === 'sound') sound(e);
      else if (e.name === 'direction') {
        const s = kid(e, 'sound');
        if (s) sound(s);
        for (const w of all(e, 'words')) if (/\bD\.\s*[CS]\.|\bda capo\b|\bdal segno\b|volte ao|\bfine\b|\bfim\b|\bcoda\b/i.test(w.text)) seen.jumpWords = true;
        if (all(e, 'segno').length) mark.segno = true;
        if (all(e, 'coda').length) mark.codaSign = true;
        for (const x of all(e, 'metronome')) {
          const v = parseFloat(textOf(x, 'per-minute').replace(',', '.')) * (UNITS[textOf(x, 'beat-unit')] ?? NaN) * (kid(x, 'beat-unit-dot') ? 1.5 : 1);
          if (v > 0 && !s?.attrs.tempo) seen.tempos.push(v);
        }
      } else if (e.name === 'barline') {
        const r = kid(e, 'repeat')?.attrs;
        if (r?.direction === 'forward') mark.forward = true;
        if (r?.direction === 'backward') mark.back = Math.max(mark.back ?? 0, Number(r.times) || 2);
        const end = kid(e, 'ending')?.attrs;
        if (end?.type === 'start') mark.endingStart = (end.number.match(/\d+/g) ?? ['1']).map(Number);
        else if (end) mark.endingStop = true;
      } else if (e.name === 'note') {
        if (kid(e, 'grace') || kid(e, 'cue')) continue;
        const d = dur(), chord = !!kid(e, 'chord');
        if (!chord) { onset = now; now += d; }
        const rest = kid(e, 'rest'), pitch = kid(e, 'pitch');
        const at = { t: onset, d, staff: textOf(e, 'staff') || '1', voice: textOf(e, 'voice') || '1' };
        if (rest?.attrs.measure === 'yes') out.restLen = Math.max(out.restLen, now);
        else out.len = Math.max(out.len, now);
        if (rest) { if (e.attrs['print-object'] !== 'no') out.rests.push(at); continue; }
        if (!pitch || !d) continue;
        const lyrics = readLyrics(e);
        const note = {
          ...at, lyrics: chord && !lyrics.size && main ? main.lyrics : lyrics, chord,
          midi: 12 * (Number(textOf(pitch, 'octave')) + 1) + STEPS[textOf(pitch, 'step')] + Math.round(Number(textOf(pitch, 'alter')) || 0) + transpose,
          tieIn: kids(e, 'tie').some((t) => t.attrs.type === 'stop'), tieOut: kids(e, 'tie').some((t) => t.attrs.type === 'start'),
        };
        if (!chord) main = note;
        out.notes.push(note);
      }
    }
    return out;
  });
}

/** Ordem em que os compassos são cantados: repetições, casas, D.C., D.S., Fine e Coda. */
export function playOrder(info) {
  const n = info.length;
  // Casas: `ending` são as passagens em que o compasso toca; as casas seguidas formam um grupo.
  let open = null, group = null;
  const marks = info.map((m, i) => {
    // Casa "2" sem nenhuma repetição antes é só um colchete desenhado: o compasso toca normalmente.
    const real = m.endingStart?.includes(1) || info.slice(0, i).some((x) => x.back);
    if (m.endingStart && real) { open = m.endingStart; group ??= { max: 0 }; group.max = Math.max(group.max, ...open); } else if (!open) group = null;
    const out = { ...m, ending: open, group: open && group };
    if (m.endingStop) open = null;
    return out;
  });
  const isLast = (i) => { const g = marks[i].group; return marks[i].ending.includes(g.max); };
  // Depois de um grupo de casas pode vir outro da mesma contagem (casas "1" e "2,3" e, adiante, "2" e "3").
  const goesOn = (i) => {
    const next = marks.slice(i).find((m) => m.forward || m.back || m.ending);
    return !!next?.ending && !next.forward && !next.ending.includes(1);
  };
  const coda = marks.findLastIndex((m) => m.coda || m.codaSign);
  const order = [];
  let i = 0, start = 0, pass = 1, jumped = false, inCoda = false;
  while (i < n && order.length < MAX_STEPS) {
    const m = marks[i];
    if ((m.forward && i !== start) || (!m.ending && i > 0 && marks[i - 1].ending && i !== start && !goesOn(i))) { start = i; pass = 1; }
    if (m.ending && (jumped ? !isLast(i) : !m.ending.includes(pass))) { i++; continue; }
    order.push(i);
    if (jumped && m.fine) break;
    if (jumped && !inCoda && coda > i && (m.tocoda || (m.codaSign && i !== coda))) { inCoda = true; i = coda; continue; }
    if (m.back && !jumped) {
      if (pass < (m.group ? m.group.max : m.back)) { pass++; i = start; continue; }
      if (!marks[i + 1]?.ending) { start = i + 1; pass = 1; }
    }
    if (!jumped && (m.dacapo || m.dalsegno)) {
      jumped = true;
      i = m.dacapo ? 0 : Math.max(0, marks.findIndex((x) => x.segno));
      continue;
    }
    i++;
  }
  return order;
}

// ---------- vozes ----------
/** Separa uma pauta em vozes de uma nota por vez. Devolve listas de notas, da mais aguda à mais grave. */
function splitStaff(notes, rests) {
  const starts = [...new Set(notes.map((n) => n.t))].sort((a, b) => a - b);
  let from = 0;
  const sounding = starts.map((t) => {
    while (from < notes.length && notes[from].t + notes[from].d <= t) from++;
    const on = [];
    for (let i = from; i < notes.length && notes[i].t <= t; i++) if (notes[i].t + notes[i].d > t) on.push(notes[i]);
    return on.sort((a, b) => b.midi - a.midi || a.voice.localeCompare(b.voice));
  });
  const share = (k) => sounding.filter((s) => s.length >= k).length / sounding.length;
  const count = share(3) > 0.5 ? 3 : share(2) > 0.15 ? 2 : 1;
  const voices = [...new Set(notes.map((n) => n.voice))];
  let lines;
  if (count === 2 && voices.length === 2 && !notes.some((n) => n.chord)) lines = splitByVoice(notes, rests, voices);
  else {
    const silent = (t, voice) => rests.find((r) => r.voice !== voice && r.t <= t && r.t + r.d > t);
    lines = Array.from({ length: count }, () => []);
    starts.forEach((t, i) => {
      const on = sounding[i];
      // Uma nota só, com pausa escrita na outra voz: apenas uma das vozes canta.
      const pause = count > 1 && on.length === 1 && silent(t, on[0].voice);
      lines.forEach((line, k) => {
        if (pause && k !== (Number(on[0].voice) < Number(pause.voice) ? 0 : count - 1)) return;
        const n = on[count === 1 ? 0 : Math.round((k * (on.length - 1)) / (count - 1))];
        if (n.t === t) line.push({ ...n });
      });
    });
  }
  for (const line of lines) line.forEach((n, i) => { if (line[i + 1]) n.d = Math.min(n.d, line[i + 1].t - n.t); });
  return { lines, extra: count < 3 && share(count + 1) > 0.05 };
}
function splitByVoice(notes, rests, voices) {
  const mean = (v) => { const p = notes.filter((n) => n.voice === v); return p.reduce((s, n) => s + n.midi, 0) / p.length; };
  const [hi, lo] = voices.sort((a, b) => mean(b) - mean(a));
  // Compasso em que só uma voz foi escrita, sem pausa na outra: as duas cantam juntas.
  const busy = new Set([...notes, ...rests].map((n) => `${n.step}|${n.voice}`));
  return [[hi, lo], [lo, hi]].map(([own, other]) => notes.filter((n) => n.voice === own || (n.voice === other && !busy.has(`${n.step}|${own}`))).map((n) => ({ ...n })));
}

const NAMES = [[/mezzo|meio.?sop/i, 'Mezzo-soprano'], [/sopr/i, 'Soprano'], [/contral|\balto/i, 'Contralto'], [/ten[oô]r/i, 'Tenor'], [/bar[ií]t/i, 'Barítono'], [/baix|bass|\bbajo/i, 'Baixo'],
  [/^s\b\.?/i, 'Soprano'], [/^[ac]\b\.?/i, 'Contralto'], [/^t\b\.?/i, 'Tenor'], [/^b\b\.?/i, 'Baixo']];
const INSTRUMENT = /piano|[oó]rg[aã]o|organ|teclad|keyb|viol|guitar|flaut|flute|trumpet|trompet|clarin|cello|contrabai|double bass|bass guitar|baixo el|drum|bater|percuss|cordas|string/i;

/** Sugere o nome de cada voz; '' = não usar. */
function suggestNames(lines) {
  const byPart = groupBy(lines, (l) => l.part);
  const free = [];
  for (const group of byPart.values()) {
    const label = group[0].partName;
    if (INSTRUMENT.test(label) && !group.some((l) => l.hasText)) { for (const l of group) l.name = ''; continue; }
    // "Soprano e Contralto", "S/A", "Tenor Baixo": um nome para cada voz da pauta.
    const words = label.match(/^[SATB]{2,4}$/) ? [...label] : label.split(/\s*[/&+,\n]\s*|\s+e\s+|\s+(?=[A-ZÀ-Ú]\w{3})/).filter(Boolean);
    const found = words.map((w) => NAMES.find(([re]) => re.test(w))?.[1]).filter(Boolean);
    if (found.length && found.length === group.length) group.forEach((l, i) => { l.name = found[i]; });
    else if (found.length === 1) group.forEach((l) => { l.name = found[0]; });
    else free.push(...group);
  }
  const mean = (l) => l.notes.reduce((s, n) => s + n.midi, 0) / l.notes.length;
  const sets = { 2: ['Voz 1', 'Voz 2'], 3: ['Soprano', 'Contralto', 'Baixo'], 4: ['Soprano', 'Contralto', 'Tenor', 'Baixo'] };
  if (free.length === 1 && lines.length === 1) free[0].name = 'Melodia';
  else if (free.length === lines.filter((l) => l.name !== '').length && sets[free.length]) {
    const set = free.length === 4 && mean(free[0]) < 63 ? ['Tenor 1', 'Tenor 2', 'Barítono', 'Baixo'] : sets[free.length];
    free.forEach((l, i) => { l.name = set[i]; });
  } else free.forEach((l, i) => { l.name = l.partName && !INSTRUMENT.test(l.partName) ? l.partName : `Voz ${i + 1}`; });
  // Nomes repetidos ganham número: Soprano 1, Soprano 2.
  for (const [name, same] of groupBy(lines, (l) => l.name)) if (name && same.length > 1) same.forEach((l, i) => { l.name = `${name} ${i + 1}`; });
}

// ---------- leitura ----------
/** Devolve { title, credit, rights, bpm, beatsPerBar, lines, warnings }. */
export function readScore(xml) {
  const doc = parseXml(xml);
  const score = kid(doc, 'score-partwise');
  if (kid(doc, 'score-timewise')) throw new ScoreError('Este tipo de MusicXML (timewise) não é aceito. Abra no MuseScore e exporte de novo.');
  if (!score) throw new ScoreError('Este arquivo não é uma partitura MusicXML.');
  const warnings = [], info = [], seen = { tempos: [], bar: null, jumpWords: false };
  const names = new Map(all(score, 'score-part').map((p) => [p.attrs.id, textOf(p, 'part-name') || textOf(p, 'part-abbreviation')]));
  const parts = kids(score, 'part').map((p) => ({ name: names.get(p.attrs.id) ?? '', measures: readPart(p, info, seen) }));
  if (!parts.some((p) => p.measures.some((m) => m.notes.length))) throw new ScoreError('Não encontrei notas nesta partitura.');

  const order = playOrder(info);
  if (order.length >= MAX_STEPS) warnings.push('As repetições desta partitura ficaram confusas e a música foi cortada. Confira o tamanho.');
  if (seen.jumpWords && !info.some((m) => m.dacapo || m.dalsegno)) warnings.push('Há um aviso de volta (como “D.C.” ou “Fim”) só como texto. O app não sabe segui-lo: confira a ordem.');

  // Desenrola as repetições em uma linha do tempo única.
  const times = new Map(), steps = [];
  const raw = parts.map(() => ({ notes: [], rests: [] }));
  let base = 0;
  order.forEach((index, step) => {
    const pass = (times.get(index) ?? 0) + 1;
    times.set(index, pass);
    const here = parts.map((p) => p.measures[index]).filter(Boolean);
    const now = { t: base, jump: step > 0 && order[step - 1] !== index - 1, back: step > 0 && index <= order[step - 1], newVerse: false };
    steps.push(now);
    parts.forEach((p, k) => {
      const m = p.measures[index];
      if (!m) return;
      // Cada passagem canta a sua estrofe; onde só há uma letra (coro), repete a mesma.
      const numbers = new Set(m.notes.flatMap((n) => [...n.lyrics.keys()]));
      const verse = numbers.has(pass) ? pass : Math.min(...numbers);
      if (pass > 1 && numbers.has(pass)) now.newVerse = true;
      for (const n of m.notes) raw[k].notes.push({ ...n, t: base + n.t, step, text: n.lyrics.get(verse) ?? null });
      for (const r of m.rests) raw[k].rests.push({ ...r, t: base + r.t, step });
    });
    base += Math.max(...here.map((m) => m.len)) || Math.max(...here.map((m) => m.restLen));
  });

  // Estrofe nova: voltou para trás e vai cantar outra letra. Repetir só o coro não conta.
  const wordless = !raw.some((r) => r.notes.some((n) => n.text));
  steps.forEach((s, i) => {
    if (!s.back) return;
    const next = steps.findIndex((x, j) => j > i && x.back);
    s.stanza = wordless || steps.slice(i, next < 0 ? undefined : next).some((x) => x.newVerse);
  });

  // Introdução instrumental: compassos inteiros antes da primeira sílaba.
  const sung = Math.min(...raw.flatMap((r) => r.notes.filter((n) => n.text).map((n) => n.step)));
  if (sung >= 2 && sung < Infinity && raw.some((r) => r.notes.some((n) => n.step < sung))) {
    for (const r of raw) for (const k of ['notes', 'rests']) r[k] = r[k].filter((n) => n.step >= sung);
    warnings.push('O começo não tem letra e foi tratado como introdução: ficou de fora.');
  }

  const lines = [];
  let divided = false;
  parts.forEach((p, k) => {
    for (const staff of [...new Set(raw[k].notes.map((n) => n.staff))].sort()) {
      const notes = dropOctaves(joinTies(raw[k].notes.filter((n) => n.staff === staff).sort((a, b) => a.t - b.t)));
      const split = splitStaff(notes, raw[k].rests.filter((r) => r.staff === staff));
      if (split.extra && !INSTRUMENT.test(p.name)) divided = true;
      for (const l of split.lines) if (l.length) lines.push({ part: k, partName: p.name.replace(/\s+/g, ' ').trim(), staff, notes: l });
    }
  });
  if (divided) warnings.push('Em alguns pontos há mais notas do que vozes. O app ficou com uma só para cada voz: ouça para conferir.');
  addText(lines, raw);
  suggestNames(lines);
  for (const l of lines) {
    const mid = l.notes.map((n) => n.midi).sort((a, b) => a - b)[l.notes.length >> 1];
    if (/^(Tenor|Barítono|Baixo)/.test(l.name) && mid > 67) {
      for (const n of l.notes) n.midi -= 12;
      warnings.push(`${l.name}: estava escrito uma oitava acima e foi abaixado.`);
    }
  }
  if (!lines.some((l) => l.hasText)) warnings.push('A partitura não tem letra. As barras vão aparecer sem as sílabas.');
  const bpm = Math.round(seen.tempos[0] ?? 0);
  if (!bpm) warnings.push('A partitura não diz a velocidade. Ajuste antes de salvar.');
  else if (seen.tempos.some((t) => Math.abs(t - seen.tempos[0]) > 1)) warnings.push('A velocidade muda no meio da música. O app usa só a primeira.');

  const who = kid(score, 'identification');
  const creator = (type) => (who ? kids(who, 'creator').filter((c) => c.attrs.type === type).map((c) => c.text.trim()).filter(Boolean) : []);
  return {
    title: textOf(kid(score, 'work'), 'work-title') || textOf(score, 'movement-title') || '',
    credit: [...new Set([...creator('composer'), ...creator('lyricist'), ...creator('poet'), ...creator('arranger')])].join(', '),
    rights: who ? textOf(who, 'rights') : '',
    bpm: Math.min(240, Math.max(30, bpm || 88)), beatsPerBar: seen.bar ?? 4, pulse: seen.pulse ?? 1,
    lines, steps, warnings,
  };
}
/** Tira o grave dobrado do acompanhamento: a voz de baixo é a nota de cima da oitava. */
function dropOctaves(notes) {
  const at = groupBy(notes, (n) => n.t);
  return notes.filter((n) => {
    const same = at.get(n.t);
    return !(n.midi < 40 && (same.length > 2 || n.midi < 36) && same.some((x) => x.midi === n.midi + 12));
  });
}
function joinTies(notes) {
  const out = [], open = new Map(); // altura → última nota ligada
  for (const n of notes) {
    const prev = open.get(n.midi);
    if (n.tieIn && prev && prev.t + prev.d === n.t) prev.d += n.d;
    else { out.push(n); open.set(n.midi, n); if (!n.tieOut) open.delete(n.midi); continue; }
    if (!n.tieOut) open.delete(n.midi);
  }
  return out;
}
/**
 * Sílaba de cada nota. Quando a letra só está em outra voz ou pauta, usa a que soa ao mesmo tempo;
 * uma nota comprida junta todas as sílabas cantadas enquanto ela dura.
 */
function addText(lines, raw) {
  const has = new Set(), byStaff = new Map(), every = new Map(); // passo → instante → sílaba
  const put = (map, key, n) => {
    if (!map.has(key)) map.set(key, new Map());
    if (!map.get(key).has(n.t)) map.get(key).set(n.t, n.text);
  };
  raw.forEach(({ notes }, k) => {
    for (const n of notes) {
      if (!n.text) continue;
      has.add(`${k}|${n.staff}|${n.voice}|${n.step}`);
      put(byStaff, `${k}|${n.staff}|${n.step}`, n);
      put(every, n.step, n);
    }
  });
  const join = (a, b) => (!a ? b : a.endsWith('-') ? a.slice(0, -1) + b : `${a} ${b}`);
  for (const l of lines) {
    l.hasText = l.notes.some((n) => n.text);
    const steps = groupBy(l.notes, (n) => n.step);
    for (const [step, notes] of steps) {
      // Se a própria voz escrita tem letra, uma nota sem sílaba é continuação da anterior.
      const borrows = new Set(notes.filter((n) => !n.text && !has.has(`${l.part}|${l.staff}|${n.voice}|${step}`)));
      if (!borrows.size) continue;
      const words = byStaff.get(`${l.part}|${l.staff}|${step}`) ?? every.get(step);
      for (const [t, text] of [...words ?? []].sort((a, b) => a[0] - b[0])) {
        const n = notes.find((x) => x.t <= t && x.t + x.d > t);
        if (borrows.has(n)) n.text = join(n.text, text);
      }
    }
  }
}

// ---------- música do app ----------
const beats = (t) => Math.round((t / Q) * 1e4) / 1e4;
const slug = (s) => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');

/** voices: [{ line, name }], na ordem em que aparecem para o cantor. */
export function buildSong(score, { id, title, credit, bpm, voices, gap = 0 }) {
  const first = Math.min(...voices.map((v) => v.line.notes[0].t));
  const start = score.steps.findLast((s) => s.t <= first).t; // pula a introdução instrumental
  const end = Math.max(...voices.map((v) => v.line.notes.at(-1)).map((n) => n.t + n.d));
  const cuts = [start, ...phraseCuts(score, voices.map((v) => v.line), start, end), end];
  // O primeiro compasso pode ser incompleto: a batida é contada a partir do segundo.
  const second = score.steps.find((s) => s.t > start);
  return withGap({
    format: 1, id, title, credit, bpm, beatsPerBar: score.beatsPerBar,
    pulse: { unit: score.pulse, phase: second ? beats(second.t - start) % score.pulse : 0 },
    gap: 0, stanzas: score.steps.filter((s) => s.stanza && s.t > start && s.t < end).map((s) => beats(s.t - start)),
    phrases: cuts.slice(1).map((to, i) => ({ from: beats(cuts[i] - start), to: beats(to - start) })),
    voices: voices.map(({ line, name }) => ({
      id: slug(name), name, hint: '',
      notes: line.notes.map((n) => ({ beat: beats(n.t - start), dur: beats(n.d), midi: n.midi, text: n.text ?? '~' })),
    })),
  }, gap);
}

/** Divide em trechos de mais ou menos 12 tempos, de preferência onde se respira. */
function phraseCuts(score, lines, start, end) {
  const lead = lines.reduce((a, b) => (b.notes.filter((n) => n.text).length > a.notes.filter((n) => n.text).length ? b : a));
  const bars = new Map(score.steps.map((s) => [s.t, s.jump]));
  const points = [{ t: start, good: 0 }];
  lead.notes.forEach((n, i) => {
    const prev = lead.notes[i - 1];
    if (!prev || n.t <= start) return;
    let good = 0, said = i - 1;
    while (said > 0 && !lead.notes[said].text) said--;
    const text = lead.notes[said].text ?? '';
    if (text.endsWith('-') || (!n.text && lead.hasText)) good -= 6; // não corta no meio da palavra
    if (/[.!?;:]["”’)]*$/.test(text)) good += 3; else if (/,["”’)]*$/.test(text)) good += 1.5;
    if (n.t - prev.t - prev.d >= Q / 2) good += 2;
    if (prev.d >= 2 * Q) good += 1;
    if (/^["“‘(]?\p{Lu}/u.test(n.text ?? '')) good += 0.5;
    if (bars.has(n.t)) good += bars.get(n.t) ? 3 : 0.5;
    good -= (2 * lines.filter((l) => l.notes.some((x) => x.t < n.t && x.t + x.d > n.t)).length) / lines.length;
    points.push({ t: n.t, good });
  });
  points.push({ t: end, good: 0 });
  // Escolhe os cortes que juntos somam o menor custo.
  const best = [{ cost: 0, from: -1 }];
  for (let i = 1; i < points.length; i++) {
    best[i] = { cost: Infinity, from: 0 };
    for (let j = i - 1; j >= 0; j--) {
      const len = (points[i].t - points[j].t) / Q;
      const cost = best[j].cost + ((len - 12) / 5) ** 2 - points[i].good;
      if (cost < best[i].cost) best[i] = { cost, from: j };
      if (len > 48 && best[i].cost < Infinity) break;
    }
  }
  const cuts = [];
  for (let i = best.at(-1).from; i > 0; i = best[i].from) cuts.unshift(points[i].t);
  return cuts;
}
