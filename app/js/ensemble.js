// Tela "Ouvir o conjunto": junta as gravações do grupo ou deste aparelho; onde falta alguém, o som do app completa.
import { Session } from './audio.js';
import { deleteTake, listTakes, saveTake } from './store.js';

const $ = (id) => document.getElementById(id);
const el = (tag, props = {}, ...kids) => { const e = Object.assign(document.createElement(tag), props); e.append(...kids); return e; };
const clock = (s) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`;

export function createEnsemble({ group, getSong, goHome, sing, explain }) {
  let song = getSong();
  let total = 0, sec = 0; // tamanho em tempos; segundos por tempo
  let tracks = [];
  let run = null;
  let loading = 0; // só a busca mais recente vale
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
  /** Cada linha é uma gravação; voz sem nenhuma vira uma linha com o som do app. */
  async function load() {
    const turn = ++loading;
    const old = tracks;
    const shared = group.inGroup(song.id);
    $('e-where').hidden = !shared;
    if (shared) {
      if (!$('e-view').options.length || $('e-view').options[0].text !== group.data.name) {
        $('e-view').replaceChildren(new Option(group.data.name, 'group'), new Option('Só neste aparelho', 'local'));
      }
    } else $('e-view').replaceChildren();
    const fromGroup = shared && $('e-view').value !== 'local';
    let takes = [];
    let note = '';
    try {
      if (fromGroup) {
        $('e-tip').textContent = 'Buscando as gravações do grupo…';
        try { await group.refresh(); } catch (e) { note = `${e.message} Mostrando o que já foi baixado. `; }
        if (turn !== loading) return;
        const list = group.takesOf(song.id);
        for (const [i, t] of list.entries()) {
          if (turn !== loading) return;
          const have = old.find((x) => x.take?.id === t.id)?.take;
          if (!have) $('e-tip').textContent = `Baixando ${i + 1} de ${list.length}…`;
          try { takes.push({ ...t, pcm: have?.pcm ?? await group.audio(t) }); } catch (e) { note ||= `Não deu para baixar todas: ${e.message} `; }
        }
      } else takes = await listTakes(song.id);
    } catch (e) { explain(e); }
    if (turn !== loading) return;
    tracks = song.voices.flatMap((voice) => {
      const mine = takes.filter((t) => t.voice === voice.id);
      return (mine.length ? mine : [null]).map((take) => {
        const key = take?.id ?? `${take ? 'local' : 'app'}-${voice.id}`;
        const was = old.find((t) => t.key === key);
        return { key, voice, take, source: was?.source ?? (take ? 'take' : 'app'), volume: was?.volume ?? 0.8, canEdit: !!take && (!fromGroup || take.mine || group.data.leader), own: !!take && (!fromGroup || take.mine), fromGroup };
      });
    });
    $('e-list').replaceChildren(...tracks.map(row));
    const missing = tracks.filter((t) => !t.take).length;
    $('e-tip').textContent = note + (!takes.length ? (fromGroup ? 'Ninguém do grupo enviou esta música ainda. Seja o primeiro: toque em “Gravar”.' : 'Nenhuma voz gravada ainda. Escolha “Gravar” em uma delas e cante a música inteira.')
      : missing ? 'O som do app completa as vozes que faltam.' : 'Todas as vozes estão gravadas.');
    paint();
  }
  function row(t) {
    const label = t.fromGroup && t.take ? `${t.take.person}, ${t.voice.name}` : t.voice.name;
    const pick = el('select', { ariaLabel: `O que tocar em ${label}` },
      ...(t.take ? [new Option('Gravação', 'take')] : []), new Option('Som do app', 'app'), new Option('Sem som', 'off'));
    pick.value = t.source;
    pick.onchange = () => { t.source = pick.value; run?.session.mixLevel(t); };
    const volume = el('input', { type: 'range', min: 0, max: 1, step: 0.05, value: t.volume, ariaLabel: `Volume de ${label}` });
    volume.oninput = () => { t.volume = Number(volume.value); run?.session.mixLevel(t); };
    const name = el('strong', {}, t.voice.name);
    if (t.fromGroup && t.take) name.append(el('small', { textContent: t.take.mine ? `${t.take.person} (você)` : t.take.person }));
    const li = el('li', {}, name, pick, volume);
    if (!t.take) {
      li.append(el('button', { textContent: 'Gravar', onclick: () => { hide(); sing(t.voice.id); } }));
      return li;
    }
    li.className = 'saved';
    const out = el('output', { textContent: `${Math.round(t.take.nudge * 1000)} ms` });
    const nudge = el('input', { type: 'range', min: -300, max: 300, step: 10, value: Math.round(t.take.nudge * 1000), ariaLabel: `Adiantar ou atrasar ${label}` });
    nudge.oninput = () => { out.textContent = `${nudge.value} ms`; };
    nudge.onchange = async () => {
      t.take.nudge = Number(nudge.value) / 1000;
      if (run) play();
      if (!t.canEdit) return; // na gravação dos outros, vale só enquanto a tela está aberta
      try { await (t.fromGroup ? group.nudge(t.take.id, t.take.nudge) : saveTake(t.take)); } catch (e) { $('e-tip').textContent = `O ajuste não foi guardado: ${e.message}`; }
    };
    const details = el('details', {}, el('summary', { textContent: 'Ajustar' }),
      el('label', {}, 'Acertar o tempo: ', out, nudge, el('small', { className: 'soft', textContent: 'Entrou atrasado? Aumente. Adiantado? Diminua.' })));
    if (t.own) details.append(el('button', { textContent: 'Gravar de novo', onclick: () => { hide(); sing(t.voice.id); } }));
    if (t.canEdit) {
      const del = el('button', { textContent: t.fromGroup ? 'Apagar do grupo' : 'Apagar gravação' });
      del.onclick = async () => {
        if (del.dataset.sure !== '1') { del.dataset.sure = '1'; del.textContent = 'Toque de novo para apagar'; return; }
        stop();
        del.disabled = true;
        try { await (t.fromGroup ? group.removeTake(t.take.id) : deleteTake(song.id, t.voice.id)); } catch (e) { del.disabled = false; $('e-tip').textContent = `Não deu para apagar: ${e.message}`; return; }
        load();
      };
      details.append(del);
    }
    li.append(details);
    return li;
  }
  $('e-view').onchange = () => { stop(); load(); };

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
  function hide() { stop(); loading++; $('ensemble').hidden = true; }
  $('e-back').onclick = () => { hide(); goHome(); };
  return { show, stop, get run() { return run; }, get tracks() { return tracks; } };
}
