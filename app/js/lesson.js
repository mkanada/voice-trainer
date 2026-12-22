// Lições de afinação para iniciantes. Código puro: regras, sem tela nem som.
import { median, verdict } from './scoring.js';

const shuffle = (a, rnd) => a.map((v) => [rnd(), v]).sort((x, y) => x[0] - y[0]).map((x) => x[1]);

// Alvos em semitons a partir da nota confortável da pessoa.
// play: o app toca antes o que deve ser cantado. hold: segundos dentro da faixa. tol: folga em semitons.
export const LESSONS = [
  { id: 'nota', title: 'Ache a sua nota', about: 'Descubra a altura mais fácil para você',
    steps: () => [{ find: true }, { targets: [0], play: true, hold: 2.5, tol: 0.7, say: 'Esta é a sua nota. Segure firme: “aaa”' }] },
  { id: 'sirene', title: 'Suba e desça', about: 'Mova a bolinha com a voz, como uma sirene',
    steps: () => [3, 0, 5, 0, -3, 0].map((t) => ({ targets: [t], hold: 0.8, tol: 0.8, say: 'Leve a bolinha até a faixa' })) },
  { id: 'imite', title: 'Imite a nota', about: 'Ouça uma nota e cante igual',
    steps: (rnd = Math.random) => [0, ...shuffle([2, -2, 4, 5, -1], rnd)].map((t) => ({ targets: [t], play: true, hold: 1.2, tol: 0.6, say: 'Cante a nota que você ouviu' })) },
  { id: 'escada', title: 'Escadinha', about: 'Suba e desça degrau por degrau',
    steps: () => [[0, 2, 4], [4, 2, 0], [0, 2, 4, 2, 0]].map((targets) => ({ targets, play: true, hold: 0.6, tol: 0.6, say: 'Cante um degrau de cada vez' })) },
];

/** Acha uma nota confortável: a pessoa segura qualquer som estável por um instante. */
export class NoteFinder {
  constructor(seconds = 1.3) { this.seconds = seconds; this.list = []; }
  update(midi, time) {
    this.list.push({ midi, time });
    while (time - this.list[0].time > this.seconds) this.list.shift();
    const voiced = this.list.filter((f) => f.midi !== null).map((f) => f.midi).sort((a, b) => a - b);
    const mid = median(voiced);
    if (voiced.length < 5) return { progress: 0, midi: null, found: null };
    const near = voiced.filter((m) => Math.abs(m - mid) <= 0.6).length;
    const full = time - this.list[0].time > this.seconds * 0.9;
    const share = near / this.list.length;
    return { progress: Math.min(1, near / (this.seconds * 47)), midi: mid, found: full && share >= 0.85 ? Math.round(mid) : null };
  }
}

/** Acompanha a voz até ela ficar tempo suficiente dentro da faixa do alvo. */
export class TargetHold {
  constructor(target, { hold, tol }) {
    Object.assign(this, { target, hold, tol, progress: 0, state: null, diff: 0, sung: null, recent: [], last: null, voicedAt: null });
  }
  update(midi, time) {
    const dt = this.last === null ? 0 : Math.min(0.1, Math.max(0, time - this.last));
    this.last = time;
    this.recent.push(midi);
    if (this.recent.length > 5) this.recent.shift();
    const heard = this.recent.filter((m) => m !== null);
    if (heard.length < 3) {
      this.voicedAt ??= time;
      if (time - this.voicedAt > 0.5) { this.state = 'mudo'; this.sung = null; }
      return this;
    }
    this.voicedAt = time;
    let sung = median(heard);
    // A oitava errada quase sempre é engano da medição ou voz de outro tipo: vale a mesma nota.
    const d = sung - this.target;
    if (Math.abs(d) > 8.5) sung -= 12 * Math.round(d / 12);
    this.sung = sung;
    this.diff = sung - this.target;
    this.state = verdict(this.diff, this.tol + (this.state === 'ok' ? 0.1 : 0));
    this.progress += this.state === 'ok' ? dt / this.hold : (-dt * 0.4) / this.hold;
    this.progress = Math.max(0, Math.min(1, this.progress));
    return this;
  }
  get done() { return this.progress >= 1; }
}
