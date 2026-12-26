// Desenha as notas como barras que passam pela tela e a voz do cantor como uma linha.
import { pitchDiff } from './scoring.js';

const css = getComputedStyle(document.documentElement);
const color = (n) => css.getPropertyValue(`--${n}`).trim();
const C = { bar: '#6b5c86', now: '#a896c9', text: color('text'), bg: '#191324', grid: '#2a2238', ok: color('ok'), baixo: color('baixo'), alto: color('alto'), mudo: '#4a4059' };
const HEAD = 0.3; // posição do "agora" na largura da tela
const ARROW = { baixo: '↑', alto: '↓' };

export class Roll {
  constructor(canvas) {
    this.canvas = canvas;
    this.g = canvas.getContext('2d');
    this.onresize = null;
    new ResizeObserver(() => { this.resize(); this.onresize?.(); }).observe(canvas);
  }
  resize() {
    const dpr = Math.min(3, devicePixelRatio || 1);
    this.w = this.canvas.clientWidth;
    this.h = this.canvas.clientHeight;
    this.canvas.width = this.w * dpr;
    this.canvas.height = this.h * dpr;
    this.g.setTransform(dpr, 0, 0, dpr, 0, 0);
  }

  /** beat = agora; glow = luz da batida (0 a 1); frames = [{beat, midi}]; states = Map(nota → estado); live = estado atual da voz */
  draw({ notes, beat, bpm, frames = [], states, live, anyOctave, from, to, glow = 0 }) {
    const { g, w, h } = this;
    if (!w || !h) return;
    const pxBeat = Math.max(w / 6.2, 80 * (60 / bpm));
    const lo = Math.min(...notes.map((n) => n.midi)) - 3;
    const hi = Math.max(...notes.map((n) => n.midi)) + 3;
    const y = (m) => h - 14 - ((m - lo) / (hi - lo)) * (h - 28);
    const x = (b) => w * HEAD + (b - beat) * pxBeat;
    const bh = Math.max(24, Math.min(38, ((h - 28) / (hi - lo)) * 1.5));

    g.fillStyle = C.bg;
    g.fillRect(0, 0, w, h);
    g.fillStyle = C.grid;
    g.fillRect(w * HEAD - 1, 0, 2, h);
    if (glow) {
      g.globalAlpha = glow;
      g.fillStyle = C.text;
      g.fillRect(w * HEAD - 4, 0, 8, h);
      g.globalAlpha = 1;
    }

    g.textBaseline = 'middle';
    for (const n of notes) {
      const x0 = x(n.beat), bw = n.dur * pxBeat - 3;
      if (x0 > w || x0 + bw < 0) continue;
      const active = beat >= n.beat && beat < n.beat + n.dur;
      const state = states?.get(n);
      const outside = n.beat < from || n.beat >= to;
      g.globalAlpha = outside ? 0.3 : 1;
      g.fillStyle = state ? C[state] : active ? C.now : C.bar;
      g.beginPath();
      if (g.roundRect) g.roundRect(x0, y(n.midi) - bh / 2, bw, bh, 7); else g.rect(x0, y(n.midi) - bh / 2, bw, bh);
      g.fill();
      const text = n.text === '~' ? '' : n.text;
      // A sílaba fica acima da barra (a linha da voz passa por dentro) e espera na borda enquanto a nota durar.
      g.font = '600 18px system-ui, sans-serif';
      const tw = g.measureText(text).width;
      g.fillStyle = C.text;
      g.fillText(text, Math.max(x0, Math.min(8, x0 + bw - tw)), y(n.midi) - bh / 2 - 13);
      if (ARROW[state] && bw > 24) {
        g.fillStyle = C.bg;
        g.fillText(ARROW[state], x0 + bw - 20, y(n.midi) + 1);
      }
    }
    g.globalAlpha = 1;

    // Linha da voz. Com oitava livre, aparece na oitava da nota que devia ser cantada.
    let i = 0, prev = null, tip = null;
    g.lineWidth = 5;
    g.lineCap = 'round';
    g.strokeStyle = C.text;
    g.beginPath();
    for (const f of frames) {
      const px = x(f.beat);
      if (px < -20 || f.midi === null) { prev = null; continue; }
      while (i < notes.length - 1 && f.beat >= notes[i].beat + notes[i].dur) i++;
      const m = anyOctave ? notes[i].midi + pitchDiff(f.midi, notes[i].midi, true) : f.midi;
      const py = Math.max(8, Math.min(h - 8, y(m)));
      if (prev && Math.abs(prev.m - m) < 4) g.lineTo(px, py); else g.moveTo(px, py);
      prev = { m };
      tip = { px, py, beat: f.beat };
    }
    g.stroke();
    if (tip && prev) {
      g.fillStyle = C[live] || C.text;
      g.strokeStyle = C.bg;
      g.lineWidth = 3;
      g.beginPath();
      g.arc(tip.px, tip.py, 11, 0, 7);
      g.fill();
      g.stroke();
    }
  }
}
