// Lições de afinação para iniciantes. Código puro: regras, sem tela nem som.
import { median, verdict } from './scoring.js';

const shuffle = (a, rnd) => a.map((v) => [rnd(), v]).sort((x, y) => x[0] - y[0]).map((x) => x[1]);

/** Melodia curta que começa na nota da pessoa e anda por graus vizinhos, sem repetir nota seguida. */
function tune(size, rnd) {
  const scale = [-5, -3, -1, 0, 2, 4, 5, 7];
  const out = [3];
  while (out.length < size) {
    const at = out.at(-1);
    const near = [-2, -1, 1, 2].map((d) => at + d).filter((i) => i >= 0 && i < scale.length);
    out.push(near[Math.floor(rnd() * near.length)]);
  }
  return out.map((i) => scale[i]);
}
const each = (list, options) => list.map((t) => ({ targets: [t].flat(), ...options }));
const up = (pattern, by) => pattern.map((t) => t + by);

// Alvos em semitons a partir da nota confortável da pessoa: de -5 a 7, com saltos de até 8
// (acima disso o TargetHold entende como a mesma nota em outra oitava).
// play: o app toca antes o que deve ser cantado. hold: segundos dentro da faixa. tol: folga em semitons.
// hidden: esconde a faixa, para achar a nota só de ouvido. wait: segundos de silêncio entre ouvir e cantar.
// O id fica guardado no aparelho como lição feita: não mude os que já existem.
export const GROUPS = [
  { title: 'Primeiros passos', lessons: [
    { id: 'nota', title: 'Ache a sua nota', about: 'Descubra a altura mais fácil para você',
      steps: () => [{ find: true }, { targets: [0], play: true, hold: 2.5, tol: 0.7, say: 'Esta é a sua nota. Segure firme: “aaa”' }] },
    { id: 'sirene', title: 'Suba e desça', about: 'Mova a bolinha com a voz, como uma sirene',
      steps: () => each([3, 0, 5, 0, -3, 0], { hold: 0.8, tol: 0.8, say: 'Leve a bolinha até a faixa' }) },
    { id: 'imite', title: 'Imite a nota', about: 'Ouça uma nota e cante igual',
      steps: (rnd = Math.random) => each([0, ...shuffle([2, -2, 4, 5, -1], rnd)], { play: true, hold: 1.2, tol: 0.6, say: 'Cante a nota que você ouviu' }) },
    { id: 'escada', title: 'Escadinha', about: 'Suba e desça degrau por degrau',
      steps: () => each([[0, 2, 4], [4, 2, 0], [0, 2, 4, 2, 0]], { play: true, hold: 0.6, tol: 0.6, say: 'Cante um degrau de cada vez' }) },
  ] },
  { title: 'Segurar a nota', lessons: [
    { id: 'longa', title: 'Nota comprida', about: 'Segure cada vez por mais tempo',
      steps: () => [3, 4.5, 6].map((hold) => ({ targets: [0], play: true, hold, tol: 0.6, say: 'Segure firme. Se faltar ar, respire e continue' })) },
    { id: 'longas', title: 'Comprida em outras alturas', about: 'Segure também mais em cima e mais embaixo',
      steps: () => each([2, -2, 4, -3, 5], { play: true, hold: 3, tol: 0.6, say: 'Segure firme. Se faltar ar, respire e continue' }) },
    { id: 'mira', title: 'Mira fina', about: 'A faixa vai ficando mais estreita',
      steps: () => [[0, 0.5], [2, 0.45], [-1, 0.4], [4, 0.35], [0, 0.3]].map(([t, tol]) => ({ targets: [t], play: true, hold: 1.5, tol, say: 'Acerte bem no meio da faixa' })) },
  ] },
  { title: 'Degraus', lessons: [
    { id: 'degrauzinho', title: 'Degrau pequeno', about: 'Mude a voz só um pouquinho',
      steps: () => each([[0, 1, 0], [0, -1, 0], [2, 1, 2], [4, 5, 4], [0, 1, 0, -1, 0]], { play: true, hold: 0.7, tol: 0.4, say: 'A mudança é bem pequena' }) },
    { id: 'porao', title: 'Escada para baixo', about: 'Desça da sua nota e volte',
      steps: () => each([[0, -1, -3], [-3, -1, 0], [0, -1, -3, -5], [-5, -3, -1, 0]], { play: true, hold: 0.6, tol: 0.6, say: 'Desça sem fazer força' }) },
    { id: 'escada5', title: 'Escada de cinco degraus', about: 'Uma escada mais alta, na ida e na volta',
      steps: () => each([[0, 2, 4, 5], [0, 2, 4, 5, 7], [7, 5, 4, 2, 0], [0, 2, 4, 5, 7, 5, 4, 2, 0]], { play: true, hold: 0.5, tol: 0.5, say: 'Cante um degrau de cada vez' }) },
    { id: 'triste', title: 'Escada triste', about: 'Parecida com a outra, mas um degrau muda',
      steps: () => each([[0, 2, 3], [3, 2, 0], [0, 2, 3, 5, 7], [7, 5, 3, 2, 0]], { play: true, hold: 0.6, tol: 0.45, say: 'Repare: o terceiro degrau é mais baixo' }) },
    { id: 'aquecer', title: 'Escada que sobe', about: 'A mesma escadinha, cada vez mais alta, como no aquecimento do coral',
      steps: () => each([0, 1, 2, 3].map((by) => up([0, 2, 4, 2, 0], by)), { play: true, hold: 0.5, tol: 0.5, say: 'Igual à anterior, um pouco mais alto' }) },
    { id: 'zigue', title: 'Zigue-zague', about: 'Dois para a frente, um para trás',
      steps: () => each([[0, 4, 2, 5], [5, 2, 4, 0], [0, 4, 2, 5, 4, 7], [7, 4, 5, 2, 4, 0]], { play: true, hold: 0.5, tol: 0.5, say: 'Suba e desça sem se perder' }) },
  ] },
  { title: 'Saltos', lessons: [
    { id: 'salto', title: 'Salto curto', about: 'Pule um degrau sem escorregar',
      steps: () => each([[0, 4], [4, 0], [0, 3], [3, 0], [0, -3, 0]], { play: true, hold: 0.8, tol: 0.5, say: 'Pule direto para a outra nota' }) },
    { id: 'saltao', title: 'Salto grande', about: 'Pule para longe e volte',
      steps: () => each([[0, 5], [5, 0], [0, 7], [7, 0], [0, -5, 0]], { play: true, hold: 0.8, tol: 0.5, say: 'Pense na nota antes de pular' }) },
    { id: 'casa', title: 'Volte para casa', about: 'Vá cada vez mais longe e volte sempre à sua nota',
      steps: () => each([[0, 2, 0, 4, 0], [0, 5, 0, 7, 0], [0, -1, 0, -3, 0, -5, 0]], { play: true, hold: 0.6, tol: 0.5, say: 'A sua nota é a casa: volte sempre a ela' }) },
    { id: 'acorde', title: 'Notas que combinam', about: 'As notas que o coral canta junto, uma de cada vez',
      steps: () => each([[0, 4, 7], [7, 4, 0], [0, 3, 7, 3, 0], [0, 5, 0, -3, 0], [0, 4, 7, 4, 0]], { play: true, hold: 0.7, tol: 0.5, say: 'Cante uma nota de cada vez' }) },
  ] },
  { title: 'Só de ouvido', lessons: [
    { id: 'escuro', title: 'Nota escondida', about: 'Sem a faixa: ache a nota só ouvindo',
      steps: (rnd = Math.random) => each([0, ...shuffle([2, 4, 5, -1, -3], rnd)], { play: true, hidden: true, hold: 1.2, tol: 0.6, say: 'Cante a nota que você ouviu' }) },
    { id: 'memoria', title: 'Guarde na cabeça', about: 'Ouça, espere em silêncio e só depois cante',
      steps: (rnd = Math.random) => shuffle([0, 2, 4, 5, -3], rnd).map((t, i) => ({ targets: [t], play: true, hidden: true, wait: 2 + Math.floor(i / 2), hold: 1.2, tol: 0.6, say: 'Cante a nota que você guardou' })) },
    { id: 'melodia', title: 'Melodia surpresa', about: 'Imite melodias curtas, diferentes a cada vez',
      steps: (rnd = Math.random) => [3, 4, 4, 5, 6].map((n) => ({ targets: tune(n, rnd), play: true, hold: 0.5, tol: 0.5, say: 'Cante a melodia, nota por nota' })) },
    { id: 'desafio', title: 'Melodia escondida', about: 'O desafio: imite a melodia sem ver as faixas',
      steps: (rnd = Math.random) => [2, 3, 3, 4, 5].map((n) => ({ targets: tune(n, rnd), play: true, hidden: true, hold: 0.5, tol: 0.5, say: 'Cante a melodia, nota por nota' })) },
  ] },
];
export const LESSONS = GROUPS.flatMap((g) => g.lessons);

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
