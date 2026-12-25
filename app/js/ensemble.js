// Tela "Ouvir o conjunto": junta as gravações guardadas; onde falta alguém, o som do app completa.
import { Session } from './audio.js';
import { deleteTake, listTakes, saveTake } from './store.js';

const $ = (id) => document.getElementById(id);
const el = (tag, props = {}, ...kids) => { const e = Object.assign(document.createElement(tag), props); e.append(...kids); return e; };
const clock = (s) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`;

export function createEnsemble({ getSong, goHome, sing, explain }) {
  let song = getSong();
  let total = 0, sec = 0; // tamanho em tempos; segundos por tempo
  let tracks = [];
  let run = null;
  let position = 0; // em segundos de música

  async function show() {
    $('home').hidden = true;
    $('practice').hidden = true;
    $('ensemble').hidden = false;
    position = 0;
    song = getSong();
    total = song.phrases.at(-1).to;
    sec = 60 / song.bpm;
    await load();
  }
  async function load() {
    let takes = [];
    try { takes = await listTakes(song.id); } catch (e) { explain(e); }
    tracks = song.voices.map((voice) => {
      const old = tracks.find((t) => t.voice === voice);
      const take = takes.find((t) => t.voice === voice.id) ?? null;
      const source = take ? (old?.take ? old.source : 'take') : old?.source === 'off' ? 'off' : 'app';
      return { voice, take, source, volume: old?.volume ?? 0.8 };
    });
    $('e-list').replaceChildren(...tracks.map(row));
    const n = takes.length;
    $('e-tip').textContent = n === 0 ? 'Nenhuma voz gravada ainda. Escolha “Gravar” em uma delas e cante a música inteira.'
      : n < song.voices.length ? 'O som do app completa as vozes que faltam.' : 'Todas as vozes estão gravadas.';
    paint();
  }
  function row(t) {
    const pick = el('select', { ariaLabel: `O que tocar em ${t.voice.name}` },
      ...(t.take ? [new Option('Gravação', 'take')] : []), new Option('Som do app', 'app'), new Option('Sem som', 'off'));
    pick.value = t.source;
    pick.onchange = () => { t.source = pick.value; run?.session.mixLevel(t); };
    const volume = el('input', { type: 'range', min: 0, max: 1, step: 0.05, value: t.volume, ariaLabel: `Volume de ${t.voice.name}` });
    volume.oninput = () => { t.volume = Number(volume.value); run?.session.mixLevel(t); };
    const li = el('li', {}, el('strong', { textContent: t.voice.name }), pick, volume);
    if (!t.take) {
      li.append(el('button', { textContent: 'Gravar', onclick: () => { hide(); sing(t.voice.id); } }));
      return li;
    }
    li.className = 'saved';
    const out = el('output', { textContent: `${t.take.nudge * 1000 | 0} ms` });
    const nudge = el('input', { type: 'range', min: -300, max: 300, step: 10, value: Math.round(t.take.nudge * 1000), ariaLabel: `Adiantar ou atrasar ${t.voice.name}` });
    nudge.oninput = () => { out.textContent = `${nudge.value} ms`; };
    nudge.onchange = async () => {
      t.take.nudge = Number(nudge.value) / 1000;
      if (run) play();
      try { await saveTake(t.take); } catch (e) { explain(e); }
    };
    const del = el('button', { textContent: 'Apagar gravação' });
    del.onclick = async () => {
      if (del.dataset.sure !== '1') { del.dataset.sure = '1'; del.textContent = 'Toque de novo para apagar'; return; }
      stop();
      try { await deleteTake(song.id, t.voice.id); } catch (e) { explain(e); }
      load();
    };
    li.append(el('details', {}, el('summary', { textContent: 'Ajustar' }),
      el('label', {}, 'Acertar o tempo: ', out, nudge, el('small', { className: 'soft', textContent: 'Entrou atrasado? Aumente. Adiantado? Diminua.' })),
      el('button', { textContent: 'Gravar de novo', onclick: () => { hide(); sing(t.voice.id); } }), del));
    return li;
  }

  async function play() {
    stop();
    if (position >= total * sec - 0.1) position = 0;
    const me = { session: new Session(), from: position };
    run = me;
    paint();
    try { await me.session.open({ mic: false }); } catch (e) { if (run === me) { stop(); explain(e); } return; }
    if (run !== me) return;
    me.t0 = me.session.mix(song, tracks, me.from);
    try { me.lock = await navigator.wakeLock?.request('screen'); } catch { /* sem problema */ }
    if (run !== me) { me.lock?.release(); return; }
    requestAnimationFrame(() => tick(me));
  }
  function stop() {
    if (!run) return;
    run.session.close();
    run.lock?.release().catch(() => {});
    run = null;
    paint();
  }
  function tick(r) {
    if (run !== r) return;
    position = Math.max(r.from, r.from + r.session.ctx.currentTime - r.session.outputDelay - r.t0);
    if (position > total * sec + 0.4) { stop(); position = 0; paint(); return; }
    paint();
    requestAnimationFrame(() => tick(r));
  }
  function paint() {
    $('e-play').textContent = run ? 'Parar' : 'Ouvir';
    $('e-seek').max = total * sec;
    if (!seeking) $('e-seek').value = position;
    $('e-time').textContent = `${clock(Math.min(position, total * sec))} de ${clock(total * sec)}`;
  }
  let seeking = false;
  $('e-seek').oninput = () => { seeking = true; };
  $('e-seek').onchange = () => { seeking = false; const on = !!run; stop(); position = Number($('e-seek').value); if (on) play(); else paint(); };
  $('e-play').onclick = () => (run ? stop() : play());
  function hide() { stop(); $('ensemble').hidden = true; }
  $('e-back').onclick = () => { hide(); goHome(); };
  return { show, stop, get run() { return run; }, get tracks() { return tracks; } };
}
