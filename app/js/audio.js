// Som: toca as vozes e captura o microfone. Só usa recursos que existem no Chrome e no Safari.
import { midiToHz, PitchDetector } from './pitch.js';
import { songStart } from './recording.js';
import { loadBank, noteBuffer } from './soundfont.js';
import { gainOf, timbreOf } from './sound.js';

const PAN = { soprano: -0.5, contralto: 0.4, tenor: -0.25, baixo: 0.5 };

const sound = { timbre: 'suave', volume: 0.75 };
const sessions = new Set(); // abertas agora, para o volume mudar na hora
export const setTimbre = (id) => { sound.timbre = id; };
export function setVolume(volume) {
  sound.volume = volume;
  for (const s of sessions) if (s.master) s.master.gain.value = gainOf(volume);
}

/** Divide o caminho em toques: cada um é uma nota atacada e o que desliza a partir dela. */
export function strokes(path) {
  const list = [];
  let previous = path[0][0];
  for (const part of path) {
    const [midi, , slide] = part;
    if (!slide || !list.length) {
      const base = slide ? previous : midi;
      list.push({ midi: base, from: base, parts: [], rate: 1 });
    }
    const s = list.at(-1);
    s.parts.push(part);
    s.rate = Math.max(s.rate, 2 ** ((midi - s.midi) / 12));
    previous = midi;
  }
  return list;
}

export class Session {
  constructor() { this.nodes = []; this.closed = false; }

  /** Tem de ser chamado a partir de um toque na tela (exigência do iPhone). */
  async open(options) {
    const bank = sound.timbre.startsWith('sf:') ? loadBank().catch(() => null) : null; // sem ela, soa o timbre do app
    await this.start(options);
    this.bank = await bank;
    this.instrument = sound.timbre;
  }

  async start({ mic, onPitch, onAudio }) {
    // Safari: avisa que vamos tocar e gravar ao mesmo tempo.
    if (navigator.audioSession) navigator.audioSession.type = mic ? 'play-and-record' : 'playback';
    const Ctx = window.AudioContext || window.webkitAudioContext;
    this.ctx = new Ctx({ latencyHint: 'interactive' });
    const resumed = this.ctx.resume();
    sessions.add(this);
    if (mic) {
      if (!navigator.mediaDevices?.getUserMedia) throw new Error('inseguro');
      this.stream = await navigator.mediaDevices.getUserMedia({
        audio: { echoCancellation: false, noiseSuppression: false, autoGainControl: false, channelCount: 1 },
      });
      if (this.closed) { this.stream.getTracks().forEach((t) => t.stop()); return; }
      this.track = this.stream.getAudioTracks()[0];
      await this.ctx.audioWorklet.addModule(new URL('./worklet.js', import.meta.url));
      if (this.closed) return;
      const detector = new PitchDetector(this.ctx.sampleRate);
      this.source = this.ctx.createMediaStreamSource(this.stream);
      this.capture = new AudioWorkletNode(this.ctx, 'capture');
      this.capture.port.onmessage = ({ data }) => {
        if (this.closed) return;
        onAudio?.(data.data, data.time);
        const r = detector.push(data.data);
        onPitch({ ...r, time: data.time - detector.windowSec / 2 });
      };
      const mute = this.ctx.createGain();
      mute.gain.value = 0;
      this.source.connect(this.capture).connect(mute).connect(this.ctx.destination);
    }
    await resumed;
  }

  /** Por onde sai todo o som: volume geral e um limitador, para poder aumentar sem estourar. */
  get out() {
    if (!this.master) {
      const limiter = this.ctx.createDynamicsCompressor();
      limiter.threshold.value = -10;
      limiter.knee.value = 6;
      limiter.ratio.value = 20;
      limiter.attack.value = 0.003;
      limiter.release.value = 0.15;
      limiter.connect(this.ctx.destination);
      this.master = this.ctx.createGain();
      this.master.gain.value = gainOf(sound.volume);
      this.master.connect(limiter);
    }
    return this.master;
  }

  get outputDelay() { return this.ctx.outputLatency || this.ctx.baseLatency || 0; }
  get inputDelay() { return this.track?.getSettings?.().latency || 0; }

  /** Um som contínuo por um caminho de notas [[midi, segundos, desliza?]]. Devolve o instante em que acaba. */
  tone(out, path, start, level) {
    if (this.bank) return this.sampled(out, path, start, level);
    const { ctx } = this;
    this.timbre ??= timbreOf(sound.timbre);
    const { harmonics, attack, sustain } = this.timbre;
    this.wave ??= ctx.createPeriodicWave(new Float32Array(harmonics.length + 1), new Float32Array([0, ...harmonics]));
    const osc = ctx.createOscillator();
    const g = ctx.createGain();
    osc.setPeriodicWave(this.wave);
    let t = start;
    osc.frequency.setValueAtTime(midiToHz(path[0][0]), start);
    for (const [midi, dur, slide] of path) {
      if (slide) osc.frequency.exponentialRampToValueAtTime(midiToHz(midi), t + dur);
      else osc.frequency.setValueAtTime(midiToHz(midi), t);
      t += dur;
    }
    g.gain.setValueAtTime(0, start);
    g.gain.linearRampToValueAtTime(level, start + attack);
    // Sons de corda batida vão sumindo, mas não de todo: a nota comprida continua servindo de guia.
    const hold = Math.max(start + attack, t - 0.07);
    // O valor no fim da queda é calculado para a soltura partir exatamente dele.
    let held = level;
    if (sustain) {
      g.gain.setTargetAtTime(level * sustain, start + attack, 0.5);
      held = level * (sustain + (1 - sustain) * Math.exp(-(hold - start - attack) / 0.5));
    }
    g.gain.setValueAtTime(held, hold);
    g.gain.linearRampToValueAtTime(0, t - 0.01);
    osc.connect(g).connect(out);
    osc.start(start);
    osc.stop(t);
    this.nodes.push(osc);
    return t;
  }

  /** O mesmo, com as notas da soundfont. Cada nota nova soa de novo; o trecho que desliza estica a anterior. */
  sampled(out, path, start, level) {
    let t = start;
    for (const { midi, from, parts, rate } of strokes(path)) {
      const length = parts.reduce((sum, [, dur]) => sum + dur, 0);
      const src = this.ctx.createBufferSource();
      const g = this.ctx.createGain();
      src.buffer = noteBuffer(this.bank, this.ctx, this.instrument, midi, length * rate);
      src.playbackRate.setValueAtTime(2 ** ((from - midi) / 12), t);
      let at = t;
      for (const [to, dur, slide] of parts) {
        if (slide) src.playbackRate.exponentialRampToValueAtTime(2 ** ((to - midi) / 12), at + dur);
        at += dur;
      }
      g.gain.setValueAtTime(0, t);
      g.gain.linearRampToValueAtTime(level, t + 0.005);
      g.gain.setValueAtTime(level, Math.max(t + 0.005, at - 0.07));
      g.gain.linearRampToValueAtTime(0, at - 0.01);
      src.connect(g).connect(out);
      src.start(t);
      src.stop(at);
      this.nodes.push(src);
      t = at;
    }
    return t;
  }

  /** Gera antes as notas da soundfont, para a geração não atrasar o começo. notes: [[midi, segundos]] */
  warm(notes) {
    if (!this.bank) return;
    for (const [midi, seconds] of notes) noteBuffer(this.bank, this.ctx, this.instrument, midi, seconds);
  }

  /** Lições: toca o caminho direto na saída. */
  path(path, start) { return this.tone(this.out, path, start, 0.3); }

  /** Batida de metrônomo, tipo bloco de madeira. */
  click(out, time, strong) {
    const { ctx } = this;
    for (const [hz, level, decay] of [[strong ? 1500 : 1050, strong ? .6 : .42, .07], [strong ? 3900 : 2750, .18, .025]]) {
      const osc = ctx.createOscillator();
      const g = ctx.createGain();
      osc.frequency.setValueAtTime(hz * 1.15, time);
      osc.frequency.exponentialRampToValueAtTime(hz, time + 0.012);
      g.gain.setValueAtTime(0, time);
      g.gain.linearRampToValueAtTime(level, time + 0.001);
      g.gain.exponentialRampToValueAtTime(0.0001, time + decay);
      osc.connect(g).connect(out);
      osc.start(time);
      osc.stop(time + decay + 0.01);
      this.nodes.push(osc);
    }
  }

  /** Batida enquanto se canta sem fone: um "tec" de ruído, sem altura, para o detector não tomá-lo por uma nota. */
  tick(out, time) {
    const { ctx } = this;
    if (!this.noise) {
      this.noise = ctx.createBuffer(1, Math.round(ctx.sampleRate * 0.05), ctx.sampleRate);
      const d = this.noise.getChannelData(0);
      for (let i = 0; i < d.length; i++) d[i] = (Math.random() * 2 - 1) * Math.exp(-i / (ctx.sampleRate * 0.008));
    }
    const src = ctx.createBufferSource();
    const band = ctx.createBiquadFilter();
    const g = ctx.createGain();
    src.buffer = this.noise;
    band.type = 'bandpass';
    band.frequency.value = 2600;
    band.Q.value = 0.8;
    g.gain.value = 0.9;
    src.connect(band).connect(g).connect(out);
    src.start(time);
    this.nodes.push(src);
  }

  /** Sininho de acerto. */
  chime(time) {
    for (const [i, hz] of [1047, 1568].entries()) {
      const osc = this.ctx.createOscillator();
      const g = this.ctx.createGain();
      const t = time + i * 0.11;
      osc.frequency.value = hz;
      g.gain.setValueAtTime(0, t);
      g.gain.linearRampToValueAtTime(0.14, t + 0.005);
      g.gain.exponentialRampToValueAtTime(0.0001, t + 0.5);
      osc.connect(g).connect(this.out);
      osc.start(t);
      osc.stop(t + 0.52);
      this.nodes.push(osc);
    }
  }

  /**
   * Agenda tudo de uma vez. t0 = instante (do relógio de áudio) em que o tempo `from` soa.
   * lead = batidas da contagem; cue = volume da nota inicial; ticks = batidas durante o canto; notes: false = nenhuma voz soa.
   */
  play(song, { voiceId, from, to, bpm, volMe, volOthers, lead = [], cue = 0, ticks = [], notes = true }) {
    const { ctx } = this;
    const sec = 60 / bpm;
    this.warm((notes ? song.voices : []).flatMap((v) => v.notes.filter((n) => n.beat >= from && n.beat < to).map((n) => [n.midi, n.dur * sec])));
    const first = cue ? song.voices.find((v) => v.id === voiceId).notes.find((n) => n.beat >= from) : null;
    if (first) this.warm([[first.midi, sec * 1.7]]);
    const t0 = ctx.currentTime + 0.25 + (from - (lead[0] ?? from)) * sec;
    const { out: master } = this;
    this.me = ctx.createGain();
    this.others = ctx.createGain();
    this.me.connect(master);
    this.others.connect(master);
    this.volumes(volMe, volOthers);
    const note = (out, midi, start, dur, level) => this.tone(out, [[midi, dur]], start, level);

    for (const v of notes ? song.voices : []) {
      const mine = v.id === voiceId;
      let out = mine ? this.me : this.others;
      if (!mine && ctx.createStereoPanner) {
        const pan = ctx.createStereoPanner();
        pan.pan.value = PAN[v.id] ?? 0;
        pan.connect(out);
        out = pan;
      }
      for (const n of v.notes) if (n.beat >= from && n.beat < to) note(out, n.midi, t0 + (n.beat - from) * sec, n.dur * sec, mine ? .3 : .16);
    }
    // Contagem com batidas secas. Para cantar, a nota inicial soa uma vez, suave, para a pessoa entrar no tom.
    const at = (b) => t0 + (b - from) * sec;
    lead.forEach((b, i) => this.click(master, at(b), i === 0));
    for (const b of ticks) this.tick(master, at(b));
    if (first) note(master, first.midi, at(lead[0]) + 0.08, sec * 1.7, cue);
    return t0;
  }

  /** Toca o conjunto a partir de `from` segundos. tracks: [{voice, take|null, source: 'take'|'app'|'off', volume}] */
  mix(song, tracks, from = 0) {
    const { ctx } = this;
    const sec = 60 / song.bpm;
    this.warm(tracks.flatMap((t) => t.voice.notes.filter((n) => n.beat * sec >= from).map((n) => [n.midi, n.dur * sec])));
    const t0 = ctx.currentTime + 0.25; // instante em que soa a posição `from`
    const { out: master } = this;
    this.levels = new Map();
    for (const t of tracks) {
      let out = master;
      if (ctx.createStereoPanner) {
        out = ctx.createStereoPanner();
        out.pan.value = PAN[t.voice.id] ?? 0;
        out.connect(master);
      }
      const app = ctx.createGain();
      const rec = ctx.createGain();
      app.connect(out);
      rec.connect(out);
      this.levels.set(t.key ?? t.voice.id, { app, rec });
      this.mixLevel(t);
      for (const n of t.voice.notes) {
        const at = n.beat * sec - from;
        if (at >= 0) this.tone(app, [[n.midi, n.dur * sec]], t0 + at, 0.22);
      }
      if (!t.take) continue;
      const buffer = ctx.createBuffer(1, t.take.pcm.length, t.take.rate);
      const data = buffer.getChannelData(0);
      for (let i = 0; i < data.length; i++) data[i] = t.take.pcm[i] / 32768;
      const src = ctx.createBufferSource();
      src.buffer = buffer;
      src.connect(rec);
      const offset = songStart(t.take) + from;
      if (offset >= 0) src.start(t0, offset); else src.start(t0 - offset, 0);
      this.nodes.push(src);
    }
    return t0;
  }
  mixLevel(t) {
    const g = this.levels?.get(t.key ?? t.voice.id);
    if (!g) return;
    g.app.gain.value = t.source === 'app' ? t.volume : 0;
    g.rec.gain.value = t.source === 'take' && t.take ? t.volume * t.take.gain : 0;
  }

  volumes(me, others) {
    if (!this.me) return;
    this.me.gain.value = me;
    this.others.gain.value = others;
  }

  close() {
    if (this.closed) return;
    this.closed = true;
    sessions.delete(this);
    for (const n of this.nodes) { try { n.stop(); } catch { /* já parou */ } }
    this.stream?.getTracks().forEach((t) => t.stop());
    this.ctx?.close().catch(() => {});
  }
}
