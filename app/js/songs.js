// Telas "Músicas" e "Conferir a música": escolher, mudar o tom, importar de MusicXML e apagar.
import { Session } from './audio.js';
import { KEYS, keyId, keyName, tooHigh, tooLow, withKey } from './key.js';
import { ScoreError, buildSong, openScore, readScore } from './musicxml.js';
import { GAPS, findStanzas, gapId, gapName, withGap } from './stanzas.js';
import { deleteSong, listSongs, listTakes, deleteTake, saveSong } from './store.js';

const $ = (id) => document.getElementById(id);
const el = (tag, props = {}, ...kids) => { const e = Object.assign(document.createElement(tag), props); e.append(...kids); return e; };
const NAMES = ['Soprano', 'Soprano 1', 'Soprano 2', 'Mezzo-soprano', 'Contralto', 'Contralto 1', 'Contralto 2', 'Tenor', 'Tenor 1', 'Tenor 2', 'Barítono', 'Baixo', 'Baixo 1', 'Baixo 2', 'Melodia'];
const MAX_BYTES = 20e6;
const gapOptions = () => GAPS.map((g) => new Option(gapName(g), g));

export function createSongs({ group, builtIn, current, choose, goHome, explain, phraseText }) {
  let score = null;
  let run = null; // prévia tocando: { session, button, label }

  // ---------- lista ----------
  async function show(quiet) {
    if (quiet !== true) group.refresh().catch(() => { /* sem internet: vale a última lista */ });
    stop();
    $('home').hidden = $('import').hidden = true;
    $('songs').hidden = false;
    $('song-where').textContent = group.data?.leader ? 'A música que você escolher vai para todo o grupo.' : 'A música fica só neste aparelho.';
    let mine = [];
    try { mine = await listSongs(); } catch (e) { console.warn(e); }
    const isBuiltIn = (id) => builtIn.some((s) => s.id === id);
    $('song-list').replaceChildren(...[...builtIn, ...mine].map((s) => {
      const open = el('button', { className: s.id === current().id ? 'last' : '', onclick: () => { stop(); $('songs').hidden = true; choose(s); } },
        el('span', {}, s.title, el('small', { textContent: s.voices.map((v) => v.name).join(', ') })));
      if (s.shift) open.querySelector('small').append(` · ${keyName(s.shift)}`);
      // Quem muda o tom é o regente; sem grupo, quem está usando o aparelho.
      const key = (group.data ? group.data.leader : !s.fromGroup) ? keyRow(s, [...builtIn, ...mine]) : '';
      if (builtIn.includes(s)) return key ? el('div', { className: 'song shared' }, open, key) : open;
      const inGroup = group.inGroup(s.id);
      if (inGroup) open.querySelector('small').append(' · no grupo');
      const actions = el('div', { className: 'actions' });
      if (group.data?.leader) {
        const share = el('button', { className: 'text', textContent: inGroup ? 'Tirar do grupo' : 'Mandar para o grupo' });
        share.onclick = async () => {
          if (inGroup && share.dataset.sure !== '1') { share.dataset.sure = '1'; share.textContent = 'Tirar e apagar as gravações do grupo?'; return; }
          share.disabled = true;
          $('song-error').textContent = '';
          try { await (inGroup ? group.unshareSong(s.id) : group.shareSong(s)); } catch (e) { $('song-error').textContent = e.message; }
          show();
        };
        actions.append(share);
      }
      const pause = !s.fromGroup && findStanzas(s).length ? pauseRow(s) : '';
      if (inGroup) return el('div', { className: 'song shared' }, open, key, pause, actions);
      const del = el('button', { className: 'text', textContent: 'Apagar', ariaLabel: `Apagar ${s.title}` });
      del.onclick = async () => {
        if (del.dataset.sure !== '1') { del.dataset.sure = '1'; del.textContent = 'Apagar também as gravações?'; return; }
        try {
          for (const t of await listTakes(s.id)) await deleteTake(s.id, t.voice);
          await deleteSong(s.id);
        } catch (e) { explain(e); return; }
        if (s.id === current().id) choose(builtIn[0], true);
        show();
      };
      actions.append(del);
      return el('div', { className: 'song shared' }, open, key, pause, actions);
    }));

    /** Escolha do tom. Só vale depois de confirmar, para dar para ouvir antes. */
    function keyRow(s, all) {
      const now = s.shift ?? 0;
      const pick = el('select', { ariaLabel: `Tom de ${s.title}` }, ...KEYS.map((k) => new Option(keyName(k), k)));
      const box = el('div', { className: 'pause' }, el('label', { className: 'field' }, 'Tom', pick));
      pick.value = now;
      pick.onchange = async () => {
        stop();
        box.querySelector('.confirm')?.remove();
        const shift = Number(pick.value);
        if (shift === now) return;
        const id = keyId(s.id, shift);
        // No tom original de uma música do app, volta a própria música do app.
        const next = builtIn.find((b) => b.id === id) ?? { ...withKey(s, shift), id };
        const recorded = isBuiltIn(s.id) ? 0 : (await listTakes(s.id).catch(() => [])).length + group.takesOf(s.id).length;
        if (Number(pick.value) !== shift) return; // já escolheu outro
        box.querySelector('.confirm')?.remove();
        const notes = [];
        if (tooLow(next)) notes.push('Neste tom há notas graves demais para o app ouvir.');
        if (tooHigh(next)) notes.push('Neste tom há notas agudas demais para o app ouvir.');
        if (recorded) notes.push(`As gravações desta música${group.takesOf(s.id).length ? ', inclusive as do grupo,' : ''} foram feitas no outro tom e serão apagadas.`);
        const hear = el('button', { textContent: 'Ouvir neste tom' });
        hear.onclick = () => play(hear, next);
        const yes = el('button', { className: 'primary', textContent: recorded ? 'Mudar e apagar as gravações' : 'Usar este tom' });
        yes.onclick = async () => {
          stop();
          yes.disabled = pick.disabled = true;
          $('song-error').textContent = '';
          try { await replace(s, next, all); } catch (e) { $('song-error').textContent = `O tom não foi mudado: ${e.message}`; }
          show();
        };
        const no = el('button', { textContent: 'Deixar como está', onclick: show });
        box.append(el('div', { className: 'confirm' }, ...notes.map((t) => el('p', { className: 'soft', textContent: t })), hear, yes, no));
      };
      return box;
    }
  }
  /** Escolha da pausa entre as estrofes de uma música já guardada. */
  function pauseRow(s) {
    const pick = el('select', { ariaLabel: `Pausa entre as estrofes de ${s.title}` }, ...gapOptions());
    const box = el('div', { className: 'pause' }, el('label', { className: 'field' }, 'Pausa entre estrofes', pick));
    pick.value = s.gap ?? 0;
    pick.onchange = async () => {
      box.querySelector('.confirm')?.remove();
      const gap = Number(pick.value);
      if (gap === (s.gap ?? 0)) return;
      const apply = async () => {
        pick.disabled = true;
        $('song-error').textContent = '';
        try { await changeGap(s, gap); } catch (e) { $('song-error').textContent = `A pausa não foi mudada: ${e.message}`; }
        show();
      };
      const n = (await listTakes(s.id).catch(() => [])).length + group.takesOf(s.id).length;
      if (!n) { apply(); return; }
      const yes = el('button', { textContent: 'Mudar e apagar as gravações', onclick: () => { yes.disabled = true; apply(); } });
      const no = el('button', { textContent: 'Deixar como está', onclick: show });
      box.append(el('div', { className: 'confirm' }, el('p', { className: 'soft', textContent: `As gravações desta música${group.takesOf(s.id).length ? ', inclusive as do grupo,' : ''} foram feitas com a pausa antiga e não vão encaixar.` }), yes, no));
    };
    return box;
  }
  const changeGap = (old, gap) => replace(old, { ...withGap(old, gap), id: gapId(old.id, gap) });
  /** Troca uma música por outra versão dela (outra pausa ou outro tom). As do app continuam na lista. */
  async function replace(old, { fromGroup, ...next }, all = []) {
    const app = (id) => builtIn.some((s) => s.id === id);
    const chosenNow = old.id === current().id;
    if (!app(next.id)) {
      const had = all.some((s) => s.id === next.id);
      await saveSong(next);
      if (group.inGroup(old.id)) {
        try { await group.shareSong(next); } catch (e) { if (!had) await deleteSong(next.id); throw e; }
      }
      else if (group.isOut(old.id)) group.keepOut(next.id);
    }
    if (!app(old.id)) {
      if (group.inGroup(old.id)) await group.unshareSong(old.id);
      for (const t of await listTakes(old.id)) await deleteTake(old.id, t.voice);
      await deleteSong(old.id);
    }
    if (chosenNow) choose(app(next.id) ? builtIn.find((s) => s.id === next.id) : next, true);
  }

  // ---------- importar ----------
  $('song-add').onclick = () => $('song-file').click();
  $('song-file').onchange = async () => {
    const [file] = $('song-file').files;
    $('song-file').value = '';
    if (!file) return;
    $('song-error').textContent = 'Lendo a partitura…';
    try {
      if (file.size > MAX_BYTES) throw new ScoreError('Este arquivo é grande demais para ser uma partitura.');
      score = readScore(await openScore(await file.arrayBuffer()));
      $('song-error').textContent = '';
      review(score.title || file.name.replace(/\.[^.]+$/, ''));
    } catch (e) {
      if (!(e instanceof ScoreError)) console.error(e);
      $('song-error').textContent = e instanceof ScoreError ? e.message : 'Não deu para ler esta partitura. Exporte de novo no MuseScore, em Arquivo → Exportar → MusicXML.';
    }
  };
  function review(title) {
    $('songs').hidden = true;
    $('import').hidden = false;
    $('i-title').value = title;
    $('i-credit').value = score.credit;
    $('i-bpm').value = score.bpm;
    $('i-rights').textContent = score.rights;
    $('i-gap-row').hidden = !score.steps.some((s) => s.stanza);
    $('i-gap').replaceChildren(...gapOptions());
    $('i-gap').value = 2;
    $('i-warnings').replaceChildren(...score.warnings.map((w) => el('li', { textContent: w })));
    $('i-voices').replaceChildren(...score.lines.map((line, i) => {
      const names = !line.name || NAMES.includes(line.name) ? NAMES : [line.name, ...NAMES];
      const pick = el('select', { ariaLabel: `Nome da ${i + 1}ª voz encontrada` }, ...names.map((n) => new Option(n, n)), new Option('Não usar', ''));
      pick.value = line.name;
      pick.onchange = () => { line.name = pick.value; refresh(); };
      const hear = el('button', { textContent: 'Ouvir', ariaLabel: `Ouvir a ${i + 1}ª voz` });
      hear.onclick = () => preview(hear, [line]);
      return el('li', {}, pick, hear);
    }));
    refresh();
    $('import').scrollTop = 0;
  }
  const chosen = () => score.lines.filter((l) => l.name);
  const make = (lines) => buildSong(score, {
    id: `minha-${Date.now().toString(36)}`, title: $('i-title').value.trim(), credit: $('i-credit').value.trim(), bpm: Number($('i-bpm').value), gap: Number($('i-gap').value),
    voices: lines.map((line, i) => ({ line, name: line.name || `voz ${i}` })),
  });
  function refresh() {
    const names = chosen().map((l) => l.name);
    const twice = names.find((n, i) => names.indexOf(n) !== i);
    const bpm = Number($('i-bpm').value);
    const problem = !names.length ? 'Escolha pelo menos uma voz.' : twice ? `Há duas vozes com o nome “${twice}”. Mude uma delas.`
      : !$('i-title').value.trim() ? 'Escreva o nome da música.' : !(bpm >= 30 && bpm <= 240) ? 'A velocidade deve ficar entre 30 e 240.' : '';
    $('i-problem').textContent = problem;
    $('i-save').disabled = $('i-hear').disabled = !!problem;
    if (problem) return;
    const song = make(chosen());
    const secs = (song.phrases.at(-1).to * 60) / song.bpm;
    $('i-size').textContent = `${Math.floor(secs / 60)} min ${Math.round(secs % 60)} s, em ${song.phrases.length} trechos`;
    const lead = song.voices.reduce((a, b) => (b.notes.filter((n) => n.text !== '~').length > a.notes.filter((n) => n.text !== '~').length ? b : a));
    $('i-phrases').replaceChildren(...song.phrases.map((p, i) => el('li', { textContent: phraseText(p, lead.notes) || `Trecho ${i + 1}` })));
  }
  $('i-title').oninput = $('i-bpm').oninput = $('i-gap').oninput = () => { stop(); refresh(); };

  function preview(button, lines) {
    if (Number($('i-bpm').value) >= 30) play(button, make(lines));
    else stop();
  }
  async function play(button, song) {
    const same = run?.button === button;
    stop();
    if (same) return;
    const me = run = { session: new Session(), button, label: button.textContent };
    button.textContent = 'Parar';
    try { await me.session.open({ mic: false }); } catch (e) { if (run === me) { stop(); explain(e); } return; }
    if (run !== me) return;
    me.session.mix(song, song.voices.map((voice) => ({ voice, take: null, source: 'app', volume: 0.8 })));
    me.timer = setTimeout(stop, ((song.phrases.at(-1).to * 60) / song.bpm + 0.5) * 1000);
  }
  function stop() {
    if (!run) return;
    clearTimeout(run.timer);
    run.session.close();
    run.button.textContent = run.label;
    run = null;
  }
  $('i-hear').onclick = () => preview($('i-hear'), chosen());
  $('i-save').onclick = async () => {
    stop();
    const song = make(chosen());
    $('i-save').disabled = true;
    try { await saveSong(song); } catch (e) {
      $('i-save').disabled = false;
      $('i-problem').textContent = e.name === 'QuotaExceededError' ? 'Não há espaço livre no aparelho para guardar.' : `Não deu para guardar: ${e.message}`;
      return;
    }
    $('import').hidden = true;
    score = null;
    choose(song);
  };
  $('i-back').onclick = show;
  $('s-back').onclick = () => { stop(); $('songs').hidden = true; goHome(); };
  return { show, stop };
}
