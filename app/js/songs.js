// Telas "Músicas" e "Conferir a música": escolher, importar de MusicXML e apagar.
import { Session } from './audio.js';
import { ScoreError, buildSong, openScore, readScore } from './musicxml.js';
import { deleteSong, listSongs, listTakes, deleteTake, saveSong } from './store.js';

const $ = (id) => document.getElementById(id);
const el = (tag, props = {}, ...kids) => { const e = Object.assign(document.createElement(tag), props); e.append(...kids); return e; };
const NAMES = ['Soprano', 'Soprano 1', 'Soprano 2', 'Mezzo-soprano', 'Contralto', 'Contralto 1', 'Contralto 2', 'Tenor', 'Tenor 1', 'Tenor 2', 'Barítono', 'Baixo', 'Baixo 1', 'Baixo 2', 'Melodia'];
const MAX_BYTES = 20e6;

export function createSongs({ builtIn, current, choose, goHome, explain, phraseText }) {
  let score = null;
  let run = null; // prévia tocando: { session, button, label }

  // ---------- lista ----------
  async function show() {
    stop();
    $('home').hidden = $('import').hidden = true;
    $('songs').hidden = false;
    let mine = [];
    try { mine = await listSongs(); } catch (e) { console.warn(e); }
    $('song-list').replaceChildren(...[...builtIn, ...mine].map((s) => {
      const open = el('button', { className: s.id === current().id ? 'last' : '', onclick: () => { $('songs').hidden = true; choose(s); } },
        el('span', {}, s.title, el('small', { textContent: s.voices.map((v) => v.name).join(', ') })));
      if (builtIn.includes(s)) return open;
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
      return el('div', { className: 'song' }, open, del);
    }));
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
    $('i-warnings').replaceChildren(...score.warnings.map((w) => el('li', { textContent: w })));
    $('i-voices').replaceChildren(...score.lines.map((line, i) => {
      const names = !line.name || NAMES.includes(line.name) ? NAMES : [line.name, ...NAMES];
      const pick = el('select', { ariaLabel: `Nome da ${i + 1}ª voz encontrada` }, ...names.map((n) => new Option(n, n)), new Option('Não usar', ''));
      pick.value = line.name;
      pick.onchange = () => { line.name = pick.value; refresh(); };
      const hear = el('button', { textContent: 'Ouvir', ariaLabel: `Ouvir a ${i + 1}ª voz` });
      hear.onclick = () => play(hear, [line]);
      return el('li', {}, pick, hear);
    }));
    refresh();
    $('import').scrollTop = 0;
  }
  const chosen = () => score.lines.filter((l) => l.name);
  const make = (lines) => buildSong(score, {
    id: `minha-${Date.now().toString(36)}`, title: $('i-title').value.trim(), credit: $('i-credit').value.trim(), bpm: Number($('i-bpm').value),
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
  $('i-title').oninput = $('i-bpm').oninput = () => { stop(); refresh(); };

  async function play(button, lines) {
    const same = run?.button === button;
    stop();
    if (same || !(Number($('i-bpm').value) >= 30)) return;
    const me = run = { session: new Session(), button, label: button.textContent };
    button.textContent = 'Parar';
    try { await me.session.open({ mic: false }); } catch (e) { if (run === me) { stop(); explain(e); } return; }
    if (run !== me) return;
    const song = make(lines);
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
  $('i-hear').onclick = () => play($('i-hear'), chosen());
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
  $('s-back').onclick = () => { $('songs').hidden = true; goHome(); };
  return { show, stop };
}
