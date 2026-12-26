// Pausa entre as estrofes. Código puro.
// A música guarda `stanzas` (tempo em que cada estrofe, a partir da segunda, começa) e `gap` (tempos de pausa já incluídos).
export const GAPS = [0, 1, 2, 3, 4, 6, 8];
const round = (b) => Math.round(b * 1e4) / 1e4;

/** Músicas importadas antes desta opção não dizem onde as estrofes começam: procura a melodia que se repete do começo ao fim. */
export function findStanzas(song) {
  if (song.stanzas) return song.stanzas;
  const total = song.phrases.at(-1).to;
  const lead = song.voices.reduce((a, b) => (b.notes.length > a.notes.length ? b : a));
  const all = song.voices.flatMap((v) => v.notes.map((n) => ({ at: n.beat, tag: `${v.id}:${n.midi}` })));
  const known = new Set(all.map((n) => `${n.tag}@${round(n.at)}`));
  for (const { beat: size } of lead.notes) {
    const times = Math.round(total / size);
    if (size < 16 || times < 2 || Math.abs(total - times * size) > 4) continue;
    const first = all.filter((n) => n.at < size);
    const starts = Array.from({ length: times - 1 }, (_, i) => round((i + 1) * size));
    // Aceita diferenças pequenas, como um final próprio na última estrofe.
    if (starts.every((s) => first.filter((n) => known.has(`${n.tag}@${round(n.at + s)}`)).length >= first.length * 0.8)) return starts;
  }
  return [];
}

/** Devolve a mesma música com `gap` tempos de pausa antes de cada nova estrofe. */
export function withGap(song, gap) {
  const stanzas = findStanzas(song);
  const add = gap - (song.gap ?? 0);
  const move = (b, before) => round(b + add * stanzas.filter((s) => (before ? s < b : s <= b)).length);
  return {
    ...song, gap, stanzas: stanzas.map((s) => move(s)),
    // O trecho que termina junto com a estrofe não inclui a pausa.
    phrases: song.phrases.map((p) => ({ from: move(p.from), to: move(p.to, true) })),
    voices: song.voices.map((v) => ({ ...v, notes: v.notes.map((n) => ({ ...n, beat: move(n.beat) })) })),
  };
}
/** Outra pausa é outra música para as gravações: muda o id, e as antigas não se misturam com as novas. */
export const gapId = (id, gap) => {
  const key = id.match(/-t-?\d+$/)?.[0] ?? ''; // o tom (key.js) continua no fim
  return `${id.slice(0, id.length - key.length).replace(/-p\d+$/, '')}-p${gap}${key}`;
};
export const gapName = (gap) => (gap === 0 ? 'Sem pausa' : gap === 1 ? '1 tempo' : `${gap} tempos`);
