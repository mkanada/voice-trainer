// Onde cai a batida, e a ordem dos trechos em "Ouvir e repetir". Código puro.
import { percentOk } from './scoring.js';

const round = (b) => Math.round(b * 1e4) / 1e4;

/** { unit, phase } em tempos. Música importada antes de `pulse` existir: batida de 1 tempo, no lugar em que mais notas começam. */
export function findPulse(song) {
  if (song.pulse) return song.pulse;
  const end = song.stanzas?.[0] ?? Infinity;
  let whole = 0, half = 0;
  for (const v of song.voices) {
    for (const n of v.notes) {
      if (n.beat >= end) break;
      if (n.beat % 1 === 0) whole++; else if (n.beat % 1 === 0.5) half++;
    }
  }
  return { unit: 1, phase: half > whole * 1.2 ? 0.5 : 0 };
}

/** Batidas de um trecho: `lead` são as `count` anteriores a ele (contagem) e `inside`, as de dentro. */
export function pulses(song, from, to, count) {
  const { unit, phase } = findPulse(song);
  // A pausa entre estrofes pode não ser múltipla da batida: cada estrofe recomeça a sua.
  const starts = [0, ...(song.stanzas ?? [])];
  const inside = [];
  starts.forEach((s, i) => {
    const end = Math.min(to, starts[i + 1] ?? Infinity);
    for (let k = 0; ; k++) {
      const b = round(s + phase + k * unit);
      if (b >= end) break;
      if (b >= from) inside.push(b);
    }
  });
  const base = starts.findLast((s) => s <= from) + phase;
  const next = Math.ceil(round((from - base) / unit));
  const lead = Array.from({ length: count }, (_, i) => round(base + (next - count + i) * unit));
  return { lead, inside };
}

/** Força da luz da batida, de 1 (na batida) a 0. */
export function glow(beats, beat, bpm) {
  const last = beats.findLast((b) => b <= beat);
  return last === undefined ? 0 : Math.max(0, 1 - ((beat - last) * 60) / bpm / 0.3);
}

const REPEAT_BELOW = 60; // % de acerto

/** Trechos de "Ouvir e repetir": quem vai mal em um trecho ouve e tenta mais uma vez; vale a melhor. */
export class Turns {
  constructor(phrases, notes) {
    this.list = phrases.filter((p) => notes.some((n) => n.beat >= p.from && n.beat < p.to)).map((p) => ({ from: p.from, to: p.to, tries: 0, best: null }));
    this.at = 0;
  }
  get now() { return this.list[this.at]; }
  /** Guarda a tentativa e avança. Devolve { pct, next: 'repeat' | 'next' | 'end' }. */
  grade(results, frames) {
    const t = this.now, pct = percentOk(results);
    t.tries++;
    if (!t.best || pct > t.best.pct) t.best = { pct, frames };
    if (pct < REPEAT_BELOW && t.tries < 2) return { pct, next: 'repeat' };
    this.at++;
    return { pct, next: this.now ? 'next' : 'end' };
  }
  /** Volta ao trecho que acabou de ser cantado. */
  back() { this.at--; }
  get frames() { return this.list.flatMap((t) => t.best?.frames ?? []); }
}
