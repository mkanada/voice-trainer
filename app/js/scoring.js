// Compara o que foi cantado com a música. Código puro, sem tela nem áudio.
export const TOLERANCE = { leve: 0.6, normal: 0.4, rigoroso: 0.25 }; // em semitons

/** Diferença em semitons (+ = cantou acima). Com anyOctave, ignora oitavas inteiras. */
export function pitchDiff(sung, target, anyOctave) {
  const d = sung - target;
  return anyOctave ? d - 12 * Math.round(d / 12) : d;
}

export const median = (list) => {
  const s = [...list].sort((a, b) => a - b);
  return s.length ? s[s.length >> 1] : null;
};

export const verdict = (diff, tol) => (Math.abs(diff) <= tol ? 'ok' : diff < 0 ? 'baixo' : 'alto');

/** Parte estável da nota: ignora o ataque e a passagem para a nota seguinte. */
export function stableRange(note, bpm) {
  const beats = bpm / 60;
  return [note.beat + Math.min(0.15 * beats, note.dur * 0.3), note.beat + note.dur - Math.min(0.08 * beats, note.dur * 0.15)];
}

/** frames: [{beat, midi|null}] em ordem. Devolve um resultado por nota. */
export function scoreNotes(notes, frames, { bpm, tol, anyOctave, shift = 0 }) {
  return notes.map((note) => {
    const [a, b] = stableRange(note, bpm);
    const inside = frames.filter((f) => f.beat - shift >= a && f.beat - shift <= b);
    const diffs = inside.filter((f) => f.midi !== null).map((f) => pitchDiff(f.midi, note.midi, anyOctave));
    if (!inside.length || diffs.length < inside.length * 0.35) return { note, state: 'mudo', diff: null };
    const diff = median(diffs);
    return { note, state: verdict(diff, tol), diff };
  });
}

export function percentOk(results) {
  let ok = 0, all = 0;
  for (const r of results) { all += r.note.dur; if (r.state === 'ok') ok += r.note.dur; }
  return all ? Math.round((100 * ok) / all) : 0;
}

/** O que mais pesou no trecho: 'ok', 'baixo', 'alto' ou 'mudo'. */
export function mainProblem(results) {
  const weight = { baixo: 0, alto: 0, mudo: 0 };
  for (const r of results) if (r.state !== 'ok') weight[r.state] += r.note.dur;
  const [state, w] = Object.entries(weight).sort((x, y) => y[1] - x[1])[0];
  return w === 0 ? 'ok' : state;
}

/** Atraso (s) que melhor encaixa a voz na música; null se não houver mudanças de nota suficientes. */
export function estimateDelay(notes, frames, { bpm, anyOctave }) {
  const voiced = frames.filter((f) => f.midi !== null);
  const changes = notes.filter((n, i) => i && n.midi !== notes[i - 1].midi).length;
  if (voiced.length < 60 || changes < 4) return null;
  const costs = [];
  for (let ms = -200; ms <= 600; ms += 10) {
    const shift = (ms / 1000) * (bpm / 60);
    let cost = 0, i = 0;
    for (const f of voiced) {
      const b = f.beat - shift;
      while (i < notes.length - 1 && b >= notes[i].beat + notes[i].dur) i++;
      cost += Math.min(2, Math.abs(pitchDiff(f.midi, notes[i].midi, anyOctave)));
    }
    costs.push({ ms, cost: cost / voiced.length });
  }
  const best = costs.reduce((p, c) => (c.cost < p.cost ? c : p));
  return best.cost > 1 ? null : best.ms / 1000;
}
