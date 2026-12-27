import { applyUpdate, startUpdates } from './pwa.js';
import { Session, setTimbre, setVolume } from './audio.js';
import { TIMBRES, families } from './sound.js';
import { customName, loadBank, useBundled, useFile } from './soundfont.js';
import { Roll } from './roll.js';
import { createGroup } from './group.js';
import { createEnsemble } from './ensemble.js';
import { Take, autoGain, songStart } from './recording.js';
import { createSongs } from './songs.js';
import { baseId } from './key.js';
import { Turns, glow, pulses } from './pulse.js';
import { listSongs, listTakes, saveTake } from './store.js';
import { createTrainer } from './trainer.js';
import { TOLERANCE, pitchDiff, median, verdict, scoreNotes, percentOk, mainProblem, estimateDelay } from './scoring.js';

const $ = (id) => document.getElementById(id);
const COUNT = 3;

const defaults = { song: null, voice: null, speed: 1, level: 'normal', volume: 0.75, timbre: 'suave', volMe: 0.7, volOthers: 0.4, withOthers: false, anyOctave: true, diag: false, delay: 0, measured: null, phonesOk: false, noPhones: false, beatLight: false, base: null, lessons: [] };
let prefs = { ...defaults };
try { prefs = { ...defaults, ...JSON.parse(localStorage.getItem('prefs')) }; } catch { /* primeira vez ou sem armazenamento */ }
const save = () => { try { localStorage.setItem('prefs', JSON.stringify(prefs)); } catch { /* segue sem guardar */ } };

const builtIn = [await (await fetch('songs/noite-feliz.json')).json()];
let song = builtIn[0];
if (prefs.song && prefs.song !== song.id) {
  try { song = (await listSongs()).find((s) => s.id === prefs.song) ?? song; } catch (e) { console.warn(e); }
}
const group = createGroup({
  builtIn, current: () => song, goHome: () => showHome(),
  // Uma música do grupo pode ter saído enquanto estava escolhida.
  onSongs: async () => {
    if (!builtIn.includes(song) && !run) {
      const all = await listSongs();
      // Se o regente mudou o tom ou a pausa, segue a versão nova.
      if (!all.some((s) => s.id === song.id)) chooseSong(all.find((s) => baseId(s.id) === baseId(song.id)) ?? builtIn[0], $('home').hidden);
    }
    if (!$('songs').hidden) songs.show(true);
  },
});
const roll = new Roll($('roll'));
let voice = null;
let run = null;        // treino em andamento
let last = null;       // último treino cantado, para mostrar na tela
let suggested = null;  // atraso sugerido

const othersVolume = () => (prefs.withOthers ? prefs.volOthers : 0);
const bpm = () => song.bpm * prefs.speed;
const phraseText = (p, notes) => notes.filter((n) => n.beat >= p.from && n.beat < p.to && n.text !== '~')
  .map((n) => (n.text.endsWith('-') ? n.text.slice(0, -1) : `${n.text} `)).join('').trim();
const section = () => {
  const p = song.phrases[$('phrase').value];
  return p ? { from: p.from, to: p.to } : { from: 0, to: song.phrases.at(-1).to };
};

// ---------- telas ----------
function showHome() {
  stop();
  $('practice').hidden = true;
  $('home').hidden = false;
  for (const b of $('voices').children) b.classList.toggle('last', b.dataset.id === prefs.voice);
  paintGroup();
  lookForNews();
  applyUpdate();
}
/** Traz do grupo o que mudou, como uma música nova do regente. Sem internet, vale a última lista. */
const lookForNews = () => group.refresh().catch(() => {}).then(paintGroup);
const atRest = () => !document.hidden && !run && !($('home').hidden && $('songs').hidden);
setInterval(() => { if (atRest()) lookForNews(); }, 60e3);
document.addEventListener('visibilitychange', () => { if (atRest()) lookForNews(); });
addEventListener('online', () => { if (atRest()) lookForNews(); });
function paintGroup() {
  $('song-group').textContent = group.songNote();
  const g = group.data;
  $('group-name').firstChild.textContent = g?.name ?? 'Meu grupo';
  $('group-tip').textContent = g ? `${g.members.length === 1 ? '1 integrante' : `${g.members.length} integrantes`}` : 'Entre com o convite do regente';
  if (group.inGroup(song.id)) {
    const n = new Set(group.takesOf(song.id).map((t) => t.voice)).size;
    $('ensemble-count').textContent = n ? `${n} de ${song.voices.length} vozes no grupo` : 'Ninguém do grupo gravou esta música ainda';
    return;
  }
  listTakes(song.id).then((t) => { $('ensemble-count').textContent = t.length ? `${t.length} de ${song.voices.length} vozes gravadas` : 'Grave cada voz e ouça todas juntas'; })
    .catch(() => { $('ensemble-count').textContent = 'Este navegador não deixou guardar gravações'; });
}
function showPractice(id) {
  voice = song.voices.find((v) => v.id === id);
  prefs.voice = id;
  save();
  last = null;
  $('p-voice').textContent = voice.name;
  // Trechos em que esta voz não canta ficam fora da lista.
  $('phrase').replaceChildren(new Option('Música inteira', 'all'), ...song.phrases.flatMap((p, i) => (
    voice.notes.some((n) => n.beat >= p.from && n.beat < p.to) ? [new Option(phraseText(p, voice.notes) || `Trecho ${i + 1}`, i)] : [])));
  $('home').hidden = true;
  $('practice').hidden = false;
  idle();
}
const tell = (...a) => feedback($('feedback'), ...a);
function feedback(el, state, big, small = '') {
  if (el.dataset.state !== state) el.dataset.state = state;
  if (el.children[0].textContent !== big) el.children[0].textContent = big;
  if (el.children[1].textContent !== small) el.children[1].textContent = small;
}
function idle() {
  $('start-row').hidden = false;
  $('stop').hidden = $('turn-row').hidden = true;
  $('phrase').disabled = false;
  $('diag').hidden = true;
  $('no-phones').disabled = false;
  paintMode();
  tell('idle', '', prefs.noPhones ? 'Comece por “Ouvir e repetir”. Depois, cante a música só com a batida.' : 'Ouça a sua voz primeiro. Depois, cante junto.');
  drawIdle();
}
function paintMode() {
  $('no-phones').checked = prefs.noPhones;
  $('echo').hidden = !prefs.noPhones;
  $('start-row').classList.toggle('no-phones', prefs.noPhones);
  $('sing').classList.toggle('primary', !prefs.noPhones);
  $('sing').textContent = prefs.noPhones ? 'Cantar só com a batida' : 'Cantar';
}
function drawIdle() {
  if (run || !voice) return;
  const s = section();
  roll.draw({ notes: voice.notes, beat: s.from, bpm: bpm(), ...s });
}
roll.onresize = drawIdle;

// ---------- treino ----------
// Modos: 'listen' (só ouvir), 'sing' (cantar o trecho) e 'echo' (o app toca um trecho, cala, e a pessoa repete).
// Sem fone, nada com altura soa enquanto o app escuta; senão ele ouviria a si mesmo.
let lastMode = 'sing';
async function start(mode) {
  if (run) return;
  const me = { mode, session: new Session(), ...section(), bpm: bpm(), t0: null };
  clear(me);
  me.noPhones = mode === 'echo' || prefs.noPhones;
  if (mode !== 'listen') lastMode = mode;
  run = me;
  $('start-row').hidden = true;
  $('stop').hidden = false;
  $('phrase').disabled = $('no-phones').disabled = true;
  tell('count', '', mode !== 'listen' ? 'Preparando o microfone…' : 'Preparando…');
  try {
    await me.session.open({ mic: mode !== 'listen', onPitch: (p) => hear(me, p), onAudio: (data, time) => me.take?.write(data, time) });
  } catch (e) {
    if (run !== me) return;
    stop();
    explain(e);
    return;
  }
  if (run !== me) return;
  if (mode === 'echo') {
    me.whole = { from: me.from, to: me.to };
    const p = song.phrases[$('phrase').value];
    me.turns = new Turns(p ? [p] : song.phrases, voice.notes);
    playTurn(me);
  } else playNow(me);
  // Só a música inteira em velocidade normal serve para juntar com as outras vozes.
  if (mode === 'sing' && me.from === 0 && me.to === song.phrases.at(-1).to && prefs.speed === 1) {
    me.take = new Take(me.session.ctx.sampleRate, me.t0, (me.to * 60) / me.bpm);
  }
  $('diag').hidden = !(prefs.diag && mode !== 'listen');
  try { me.lock = await navigator.wakeLock?.request('screen'); } catch { /* a tela pode apagar; não impede o treino */ }
  if (run !== me) { me.lock?.release(); return; }
  requestAnimationFrame(() => tick(me));
}
const clear = (r) => Object.assign(r, { frames: [], recent: [], states: new Map(), live: null, liveAt: 0, note: null });
/** Agenda o som de r.from a r.to: as vozes ou, se a pessoa canta sem fone, só a batida. */
function playNow(r, sings = r.mode !== 'listen') {
  const { lead, inside } = pulses(song, r.from, r.to, r.phase === 'app' ? 0 : COUNT);
  const bare = sings && r.noPhones;
  r.lead = lead;
  r.beats = bare ? [...lead, ...inside] : [];
  r.t0 = r.session.play(song, {
    voiceId: voice.id, from: r.from, to: r.to, bpm: r.bpm, volMe: prefs.volMe, volOthers: othersVolume(),
    lead, cue: !sings ? 0 : bare ? 0.3 : 0.13, ticks: bare && !prefs.beatLight ? inside : [], notes: !bare,
  });
}
/** "Ouvir e repetir": o app toca o trecho da vez; o microfone é ignorado até ele calar. */
function playTurn(r) {
  const { from, to } = r.turns.now;
  clear(r);
  $('turn-row').hidden = true;
  Object.assign(r, { from, to, phase: 'app' });
  // A última nota pode passar do fim do trecho.
  r.quiet = Math.max(to, ...song.voices.flatMap((v) => v.notes.filter((n) => n.beat >= from && n.beat < to).map((n) => n.beat + n.dur)));
  playNow(r, false);
}
/** Passa de "app toca" para "você canta" e para "como foi". O trecho seguinte só toca quando a pessoa pede. Devolve true quando acabou. */
function moveTurn(r, beat) {
  const now = r.session.ctx.currentTime;
  if (r.phase === 'app') {
    if (beat > r.quiet) { r.phase = 'me'; playNow(r); }
  } else if (r.phase === 'me') {
    if (beat <= r.to + 0.6 * (r.bpm / 60)) return false;
    const results = score(r, voice.notes.filter((n) => n.beat >= r.from && n.beat < r.to));
    const { pct, next } = r.turns.grade(results, r.frames);
    if (next === 'end') return true;
    const problem = mainProblem(results);
    r.said = [pct >= 80 ? 'ok' : problem, pct >= 80 ? 'Muito bem!' : ADVICE[problem], next === 'repeat' ? 'Vamos de novo: escute' : `Trecho ${r.turns.at} de ${r.turns.list.length}`];
    r.phase = 'said';
    r.until = next === 'repeat' ? now + 2.2 : Infinity;
    $('turn-row').hidden = next === 'repeat';
  } else if (now > r.until) playTurn(r);
  return false;
}
function stop() {
  if (!run) return;
  run.session.close();
  run.lock?.release().catch(() => {});
  run = null;
  if (voice) idle();
}
function explain(e) {
  console.error(e);
  const text = {
    NotAllowedError: 'O microfone está bloqueado. Toque no cadeado ao lado do endereço, libere o microfone e tente de novo.',
    NotFoundError: 'Não encontrei um microfone neste aparelho.',
    NotReadableError: 'O microfone está em uso por outro aplicativo. Feche a ligação ou o gravador e tente de novo.',
  }[e.name] || (e.message === 'inseguro' ? 'O navegador só libera o microfone em um endereço seguro (https).' : `O áudio não abriu: ${e.message}`);
  $('problem-text').textContent = text;
  $('problem').showModal();
}

const beatAt = (r, time) => r.from + ((time - r.t0) * r.bpm) / 60;
const noteAt = (b) => voice.notes.find((n) => b >= n.beat && b < n.beat + n.dur);
/** Pausa que vale avisar: a última nota já acabou há um tempo e a próxima ainda demora. */
const resting = (r, b) => !voice.notes.some((n) => n.beat >= r.from && n.beat < r.to && b >= n.beat - 1 && b < n.beat + n.dur + 0.5);

/** Chega uma medida do microfone (~47 por segundo). */
function hear(r, p) {
  r.mic = p;
  if (r.t0 === null || run !== r || (r.phase && r.phase !== 'me')) return;
  const delay = r.session.outputDelay + r.session.inputDelay + prefs.delay / 1000;
  const beat = beatAt(r, p.time - delay);
  if (beat < r.from || beat >= r.to) return;
  r.delay = delay;
  r.frames.push({ beat, midi: p.midi });
  const note = noteAt(beat);
  if (!note) { r.note = r.live = null; return; }
  if (r.note !== note) { r.note = note; r.recent = []; r.noteSince = p.time; }
  r.recent.push(p.midi);
  if (r.recent.length > 7) r.recent.shift();
  // Espera a voz assentar na nota nova antes de opinar.
  if (p.time - r.noteSince < 0.14) return;
  const heard = r.recent.filter((m) => m !== null);
  if (heard.length >= 4) {
    const diff = pitchDiff(median(heard), note.midi, prefs.anyOctave);
    // Folga para sair do "Isso!", senão a mensagem fica piscando no limite.
    const tol = TOLERANCE[prefs.level] + (r.live === 'ok' ? 0.08 : 0);
    r.live = verdict(diff, tol);
    r.diff = diff;
    r.liveAt = p.time;
  } else if (p.time - r.liveAt > 0.5) r.live = 'mudo';
}

function tick(r) {
  if (run !== r) return;
  const beat = beatAt(r, r.session.ctx.currentTime - r.session.outputDelay);
  if (r.mode !== 'listen' && r.phase !== 'app') {
    for (const n of voice.notes) {
      if (n.beat < r.from || n.beat >= r.to || r.states.has(n) || beat < n.beat + n.dur + 0.4) continue;
      r.states.set(n, score(r, [n])[0].state);
    }
  }
  const part = r.turns && r.turns.list.length > 1 ? `Trecho ${r.turns.at + 1} de ${r.turns.list.length}` : '';
  if (r.phase === 'app') tell('count', 'Escute', part);
  else if (r.phase === 'said') tell(r.said[0], r.said[1], r.said[2]);
  else if (beat < r.from) tell('count', String(Math.min(COUNT, COUNT + 1 - r.lead.filter((b) => b <= beat).length)), r.turns ? 'Agora é a sua vez' : r.mode === 'sing' ? 'Prepare a sua primeira nota' : '');
  else if (r.mode === 'listen') tell('idle', '', 'Acompanhe as barras: mais alta, mais agudo');
  else {
    const far = Math.abs(r.diff) > 2 ? 'bastante' : 'um pouco';
    if (beat >= r.to) { /* acabou: fica a última mensagem */ } else if (resting(r, beat)) tell('count', '', 'Pausa: espere a sua vez');
    else if (r.live === 'ok') tell('ok', 'Isso!');
    else if (r.live === 'baixo') tell('baixo', 'Suba ↑', far);
    else if (r.live === 'alto') tell('alto', 'Desça ↓', far);
    else if (r.live === 'mudo') tell('mudo', 'Cante!', 'Não estou ouvindo a sua voz');
    else tell('count', 'Cante!');
  }
  roll.draw({ notes: voice.notes, beat: Math.min(beat, r.to), bpm: r.bpm, frames: r.frames, states: r.states, live: r.live, anyOctave: prefs.anyOctave, from: r.from, to: r.to, glow: glow(r.beats, beat, r.bpm) });
  if (!$('diag').hidden) diagnose(r);
  if (r.turns ? moveTurn(r, beat) : beat > r.to + 0.6 * (r.bpm / 60)) {
    // O resultado é do trecho todo que foi pedido, com a melhor tentativa de cada parte.
    if (r.turns) Object.assign(r, r.whole, { frames: r.turns.frames });
    finish(r);
    return;
  }
  requestAnimationFrame(() => tick(r));
}
const options = (r) => ({ bpm: r.bpm, tol: TOLERANCE[prefs.level], anyOctave: prefs.anyOctave });
const score = (r, notes) => scoreNotes(notes, r.frames, options(r));

function diagnose(r) {
  const { ctx, track } = r.session;
  const s = track?.getSettings?.() ?? {};
  const ms = (v) => `${Math.round(v * 1000)} ms`;
  const p = r.mic;
  $('diag').textContent = [
    p?.midi != null ? `voz ${p.hz.toFixed(1)} Hz  clareza ${p.clarity.toFixed(2)}` : 'voz —',
    `volume ${p ? (20 * Math.log10(p.rms + 1e-6)).toFixed(0) : '—'} dB   desvio ${r.diff?.toFixed(2) ?? '—'}`,
    `atraso saída ${ms(r.session.outputDelay)}  entrada ${ms(r.session.inputDelay)}  ajuste ${prefs.delay} ms`,
    `${ctx.sampleRate} Hz  eco ${s.echoCancellation}  ruído ${s.noiseSuppression}  ganho ${s.autoGainControl}`,
  ].join('\n');
}

// ---------- resultado ----------
const ADVICE = {
  ok: 'Muito bem!', baixo: 'Você ficou baixo: suba um pouco.', alto: 'Você ficou alto: desça um pouco.', mudo: 'Quase não ouvi a sua voz aqui.',
};
function finish(r) {
  const notes = voice.notes.filter((n) => n.beat >= r.from && n.beat < r.to);
  const { mode } = r;
  stop();
  if (mode === 'listen') { tell('idle', '', prefs.noPhones ? 'Agora é a sua vez: toque em “Ouvir e repetir”.' : 'Agora é a sua vez: toque em Cantar.'); return; }
  const results = score(r, notes);
  last = { results, frames: r.frames };
  const est = estimateDelay(notes, r.frames, options(r));
  // Diferenças pequenas são do próprio cantor, não do aparelho.
  suggested = est === null ? null : Math.abs(est) < 0.04 ? prefs.delay : Math.max(-100, Math.min(500, prefs.delay + Math.round(est * 100) * 10));

  const pct = percentOk(results);
  offerTake(r, est, pct);
  const silent = results.every((x) => x.state === 'mudo');
  $('r-score').textContent = silent ? '' : `${pct}%`;
  $('r-title').textContent = silent ? 'Não ouvi a sua voz' : pct >= 85 ? 'Muito afinado!' : pct >= 55 ? 'Está no caminho' : 'Vamos treinar por partes';
  $('r-note').textContent = silent ? 'Chegue o microfone mais perto da boca e cante mais forte.' : 'do trecho cantado ficou afinado';
  $('r-phrases').replaceChildren(...song.phrases.flatMap((p, i) => {
    const part = results.filter((x) => x.note.beat >= p.from && x.note.beat < p.to);
    if (!part.length) return [];
    const li = document.createElement('li');
    const words = document.createElement('div');
    words.className = 'words';
    for (const { note, state } of part) {
      if (note.text === '~') continue;
      const s = document.createElement('span');
      s.className = `s-${state}`;
      s.textContent = note.text.replace(/-$/, '');
      words.append(s, note.text.endsWith('-') ? '' : ' ');
    }
    const advice = document.createElement('div');
    advice.className = 'advice';
    const problem = mainProblem(part);
    const good = percentOk(part) >= 80;
    advice.textContent = good && problem !== 'ok' ? 'Quase tudo certo.' : ADVICE[problem];
    li.append(words, advice);
    if (problem !== 'ok') {
      const b = document.createElement('button');
      b.textContent = 'Treinar';
      b.setAttribute('aria-label', `Treinar o trecho ${phraseText(p, voice.notes) || i + 1}`);
      b.onclick = () => { $('phrase').value = i; $('result').close(); drawIdle(); start(prefs.noPhones ? 'echo' : 'sing'); };
      li.append(b);
    }
    return [li];
  }));
  $('result').showModal();
  $('result').scrollTop = 0;
}

// ---------- gravação ----------
let fresh = null;    // gravação que acabou de ser feita, ainda não guardada
let preview = null;
function endPreview() {
  preview?.close();
  preview = null;
  $('r-hear').textContent = 'Ouvir como ficou';
}
async function offerTake(r, est, pct) {
  endPreview();
  fresh = null;
  const silent = !r.frames.some((f) => f.midi !== null);
  const send = group.inGroup(song.id);
  $('r-rec').hidden = silent;
  $('r-hear').parentElement.hidden = !r.take;
  $('r-save').disabled = false;
  $('r-save').textContent = send ? 'Enviar para o grupo' : 'Guardar no conjunto';
  $('r-rec-note').textContent = !r.take ? `Para juntar com as outras vozes, ${prefs.noPhones ? 'toque em “Cantar só com a batida”, com' : 'cante'} a música inteira na velocidade normal.`
    : send && pct < 80 ? `Ficou em ${pct}%. Você escolhe: enviar assim mesmo ou cantar de novo.`
    : group.data && !send ? 'Esta música não está no grupo, então a gravação fica só neste aparelho.' : '';
  if (!r.take || silent) return;
  const { pcm, rate } = r.take;
  // O que sobrar de atraso depois da compensação do aparelho é acertado aqui, medido pela própria voz.
  // Voz que quase não muda de nota não dá para medir: vale a última medida deste aparelho.
  const extra = prefs.delay / 1000;
  if (est !== null && Math.abs(est) <= 0.3) { prefs.measured = est + extra; save(); }
  const nudge = prefs.measured === null ? 0 : Math.max(-0.3, Math.min(0.3, prefs.measured - extra));
  const mine = { song: song.id, voice: voice.id, rate, pcm, delay: r.delay ?? 0, nudge, gain: autoGain(pcm, rate), percent: pct, date: Date.now() };
  fresh = mine;
  if (send) {
    if (group.takesOf(song.id).some((t) => t.mine && t.voice === mine.voice)) $('r-save').textContent = 'Trocar a do grupo';
    return;
  }
  try {
    if ((await listTakes(song.id)).some((t) => t.voice === mine.voice) && fresh === mine && !$('r-save').disabled) $('r-save').textContent = 'Trocar a gravação guardada';
  } catch { /* o erro aparece ao guardar */ }
}
$('r-hear').onclick = async () => {
  if (preview) { endPreview(); return; }
  const s = preview = new Session();
  $('r-hear').textContent = 'Parar';
  const v = song.voices.find((x) => x.id === fresh.voice);
  try { await s.open({ mic: false }); } catch (e) { endPreview(); explain(e); return; }
  if (preview !== s) return;
  s.mix(song, [{ voice: v, take: fresh, source: 'take', volume: 1 }]);
  setTimeout(() => { if (preview === s) endPreview(); }, (fresh.pcm.length / fresh.rate - songStart(fresh) + 0.3) * 1000);
};
$('r-save').onclick = async () => {
  const take = fresh;
  const send = group.inGroup(take.song);
  const label = $('r-save').textContent;
  const paint = (text, note, again = false) => {
    if (fresh !== take) return; // já é outra gravação na tela
    $('r-save').textContent = text;
    $('r-rec-note').textContent = note;
    $('r-save').disabled = !again;
  };
  paint(send ? 'Enviando…' : 'Guardando…', '');
  let kept = true;
  try { await saveTake(take); } catch (e) {
    kept = false;
    if (!send) { paint(label, e.name === 'QuotaExceededError' ? 'Não há espaço livre no aparelho para guardar.' : `Não deu para guardar: ${e.message}`, true); return; }
  }
  if (!send) { paint('Guardada ✓', 'Ficou só neste aparelho. Ouça com as outras em “Ouvir o conjunto”, na tela inicial.'); return; }
  try {
    await group.send(take);
    paint('Enviada ✓', 'O grupo já pode ouvir, em “Ouvir o conjunto”, na tela inicial.');
  } catch (e) { paint('Tentar de novo', `Não foi enviada: ${e.message}${kept ? ' Ela está guardada neste aparelho.' : ''}`, true); }
};
$('result').addEventListener('close', endPreview);

/** Mostra o que este navegador consegue comprimir; vai orientar o envio para a central. */
async function showFormats() {
  const ok = [];
  for (const [name, type] of [['Opus/WebM', 'audio/webm;codecs=opus'], ['AAC/MP4', 'audio/mp4;codecs=mp4a.40.2'], ['Opus/MP4', 'audio/mp4;codecs=opus']]) {
    if (window.MediaRecorder?.isTypeSupported(type)) ok.push(name);
  }
  const enc = [];
  for (const [name, codec] of [['Opus', 'opus'], ['AAC', 'mp4a.40.2']]) {
    const r = await window.AudioEncoder?.isConfigSupported({ codec, sampleRate: 48000, numberOfChannels: 1, bitrate: 96000 }).catch(() => null);
    if (r?.supported) enc.push(name);
  }
  $('formats').textContent = `Formatos deste navegador. Gravador: ${ok.join(', ') || 'nenhum'}. Codificador: ${enc.join(', ') || 'nenhum'}.`;
}

// ---------- ajustes ----------
setVolume(prefs.volume);
setTimbre(prefs.timbre);
loadBank().catch(() => {}); // baixa já, para funcionar depois sem internet
/** O mesmo volume aparece no treino, no conjunto e nas lições. */
const volumes = document.querySelectorAll('.master-volume');
for (const input of volumes) {
  input.value = prefs.volume;
  input.oninput = () => {
    prefs.volume = Number(input.value);
    save();
    setVolume(prefs.volume);
    for (const other of volumes) other.value = prefs.volume;
  };
}
const optgroup = (label, items) => {
  const g = document.createElement('optgroup');
  g.label = label;
  g.append(...items.map((t) => new Option(t.name, t.id)));
  return g;
};
/** Primeiro os sons do app; os da soundfont entram quando ela termina de abrir. */
async function fillTimbres(message = '') {
  const select = $('timbre');
  const show = (groups, text) => {
    select.replaceChildren(optgroup('Do app (leves)', TIMBRES), ...groups);
    // O instrumento escolhido pode ainda não ter aberto.
    if (![...select.options].some((o) => o.value === prefs.timbre)) select.add(new Option('Instrumento escolhido', prefs.timbre));
    select.value = prefs.timbre;
    $('font-info').textContent = text;
  };
  show([], 'Abrindo os instrumentos…');
  try {
    const bank = await loadBank();
    // Outra soundfont pode não ter o instrumento escolhido: passa a valer o primeiro dela.
    if (prefs.timbre.startsWith('sf:') && bank.find(prefs.timbre).id !== prefs.timbre) {
      prefs.timbre = bank.instruments[0].id;
      save();
      setTimbre(prefs.timbre);
    }
    const name = customName() ?? 'TimGM6mb (GPL-2)';
    show(families(bank.instruments).map((f) => optgroup(f.name, f.list)), message || `${bank.instruments.length} instrumentos da soundfont ${name}.`);
  } catch {
    show([], 'Os instrumentos da soundfont ainda não foram baixados. Ligue a internet e abra os Ajustes de novo.');
  }
  $('font-default').hidden = !customName();
}
$('font-pick').onclick = () => $('font-file').click();
$('font-file').onchange = async (e) => {
  const [file] = e.target.files;
  e.target.value = '';
  if (!file) return;
  $('font-info').textContent = 'Abrindo o arquivo…';
  try {
    await useFile(file);
    await fillTimbres();
  } catch {
    await fillTimbres('Não consegui usar esse arquivo. Escolha uma soundfont .sf2, .sf3 ou .dls.');
  }
};
$('font-default').onclick = async () => { await useBundled().catch(() => {}); await fillTimbres(); };
let sample = null; // amostra do som escolhido
async function playSample() {
  sample?.close();
  const s = sample = new Session();
  try { await s.open({ mic: false }); } catch (e) { explain(e); return; }
  if (sample !== s) return;
  const notes = [[60, 0.5], [64, 0.5], [67, 1]];
  s.warm(notes);
  s.path(notes, s.ctx.currentTime + 0.1);
  setTimeout(() => s.close(), 2500);
}
$('timbre').onchange = (e) => { prefs.timbre = e.target.value; save(); setTimbre(prefs.timbre); playSample(); };
$('timbre-hear').onclick = playSample;
$('settings').addEventListener('close', () => sample?.close());
function fillSettings() {
  $('speed').value = prefs.speed;
  fillTimbres();
  $('level').value = prefs.level;
  $('vol-me').value = prefs.volMe;
  $('vol-others').value = prefs.volOthers;
  $('any-octave').checked = prefs.anyOctave;
  $('beat-light').checked = prefs.beatLight;
  $('show-diag').checked = prefs.diag;
  $('delay').value = prefs.delay;
  $('delay-out').textContent = `${prefs.delay} ms`;
  const has = suggested !== null;
  $('delay-tip').textContent = has ? (suggested === prefs.delay ? 'O ajuste atual está bom para este aparelho.' : `No último treino, ${suggested} ms encaixou melhor a voz na música.`) : 'Cante a música inteira uma vez para o app sugerir um valor.';
  $('use-delay').hidden = !has || suggested === prefs.delay;
  $('use-delay').textContent = `Usar ${suggested} ms`;
}
const bind = (id, key, read) => $(id).addEventListener('input', (e) => {
  prefs[key] = read(e.target);
  save();
  fillSettings();
  run?.session.volumes(prefs.volMe, othersVolume());
  drawIdle();
});
bind('speed', 'speed', (e) => Number(e.value));
bind('level', 'level', (e) => e.value);
bind('vol-me', 'volMe', (e) => Number(e.value));
bind('vol-others', 'volOthers', (e) => Number(e.value));
bind('with-others', 'withOthers', (e) => e.checked);
bind('any-octave', 'anyOctave', (e) => e.checked);
bind('beat-light', 'beatLight', (e) => e.checked);
bind('show-diag', 'diag', (e) => e.checked);
bind('delay', 'delay', (e) => Number(e.value));
$('use-delay').onclick = () => { prefs.delay = suggested; save(); fillSettings(); };

// ---------- botões ----------
$('with-others').checked = prefs.withOthers;
function paintSong() {
  $('song-title').textContent = $('p-title').textContent = $('e-song').textContent = song.title;
  $('song-credit').textContent = song.credit;
  $('voices').replaceChildren(...song.voices.map((v) => {
    const b = document.createElement('button');
    b.dataset.id = v.id;
    b.append(v.name, Object.assign(document.createElement('small'), { textContent: v.hint }));
    b.onclick = () => showPractice(v.id);
    return b;
  }));
}
/** Troca a música do app. Com `quiet`, não muda de tela. */
function chooseSong(next, quiet) {
  song = next;
  voice = last = suggested = null;
  prefs.song = song.id;
  save();
  paintSong();
  if (quiet) return;
  group.keepOut(song.id, false); // escolher de novo é querer a música no grupo
  showHome();
}
const singNow = () => (prefs.phonesOk || prefs.noPhones ? start('sing') : $('phones').showModal());
$('back').onclick = showHome;
$('listen').onclick = () => start('listen');
$('sing').onclick = singNow;
$('stop').onclick = stop;
$('turn-next').onclick = () => { if (run?.phase === 'said') playTurn(run); };
$('turn-again').onclick = () => { if (run?.phase === 'said') { run.turns.back(); playTurn(run); } };
$('echo').onclick = () => start('echo');
$('no-phones').onchange = (e) => { prefs.noPhones = e.target.checked; save(); idle(); };
$('phones-none').onclick = () => { prefs.noPhones = true; save(); $('phones').close(); idle(); };
$('again').onclick = () => { $('result').close(); start(lastMode); };
$('phones-ok').onclick = () => { prefs.phonesOk = true; save(); $('phones').close(); start('sing'); };
$('phrase').onchange = drawIdle;
const openSettings = () => { stop(); showFormats(); fillSettings(); $('settings').showModal(); };
$('open-settings').onclick = $('home-settings').onclick = openSettings;
for (const b of document.querySelectorAll('[data-close]')) b.onclick = () => b.closest('dialog').close();
document.addEventListener('visibilitychange', () => { if (document.hidden) { stop(); endPreview(); ensemble.stop(); songs.stop(); trainer.interrupt(); } });
const ensemble = createEnsemble({
  group, getSong: () => song, explain, goHome: showHome,
  sing(id) { showPractice(id); $('phrase').value = 'all'; prefs.speed = 1; save(); drawIdle(); singNow(); },
});
$('open-ensemble').onclick = () => ensemble.show();
const songs = createSongs({ group, builtIn, current: () => song, choose: chooseSong, goHome: showHome, explain, phraseText });
$('open-songs').onclick = songs.show;
const trainer = createTrainer({ prefs, save, explain, feedback, goHome: showHome });
$('learn').onclick = trainer.showList;

paintSong();
showHome();
window.__treino = { group, trainer, ensemble, get run() { return run; }, get last() { return last; }, noteAt, beatAt }; // usado pelo teste automático
// Link de convite: some do endereço logo, para não ficar no histórico nem ir junto num print.
const followLink = () => {
  if (!location.hash) return;
  const link = location.hash;
  history.replaceState(null, '', location.pathname);
  if (run) return;
  ensemble.stop();
  songs.stop();
  trainer.interrupt();
  for (const d of document.querySelectorAll('dialog[open]')) d.close();
  for (const s of document.querySelectorAll('.screen')) s.hidden = true;
  if (!group.open(link)) showHome();
};
addEventListener('hashchange', followLink);
followLink();
startUpdates();
