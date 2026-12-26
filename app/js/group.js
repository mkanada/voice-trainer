// O grupo na central: entrar, sincronizar, enviar e baixar gravações, e a tela "Meu grupo".
import { CODEC, compress, expand } from './codec.js';
import { deleteAudio, deleteSong, deleteTake, listAudio, listSongs, listTakes, saveAudio, saveSong } from './store.js';

const $ = (id) => document.getElementById(id);
const el = (tag, props = {}, ...kids) => { const e = Object.assign(document.createElement(tag), props); e.append(...kids); return e; };
const read = (k) => { try { return JSON.parse(localStorage.getItem(k)); } catch { return null; } };
const write = (k, v) => { if (v) localStorage.setItem(k, JSON.stringify(v)); else localStorage.removeItem(k); };

/** Botão que só age no segundo toque. */
function sure(label, question, action) {
  const b = el('button', { textContent: label });
  b.onclick = () => {
    if (b.dataset.sure !== '1') { b.dataset.sure = '1'; b.textContent = question; return; }
    action();
  };
  return b;
}

export function createGroup({ builtIn, current, goHome, onSongs }) {
  let creds = read('group');       // { token, member, invite }
  let data = creds ? read('groupData') : null; // última lista recebida; vale sem internet
  const out = new Set(read('groupOut') ?? []); // músicas que o regente tirou: não voltam sozinhas
  let shareError = '';
  let pending = null;              // link aberto: { invite } ou { key }

  async function api(method, path, { json, body, headers, token = creds?.token } = {}) {
    let r;
    try {
      r = await fetch(`/api/${path}`, { method, body: json ? JSON.stringify(json) : body, headers: { ...(token && { Authorization: `Bearer ${token}` }), ...headers } });
    } catch { throw Object.assign(new Error('Sem conexão com a internet.'), { offline: true }); }
    if (r.ok) return r;
    const message = (await r.json().catch(() => null))?.error ?? 'A central não respondeu. Tente de novo em instantes.';
    if (r.status === 401 && creds && token === creds.token) await forget();
    throw new Error(message);
  }
  /** Sai do grupo neste aparelho: some o que era do grupo, ficam as gravações próprias das músicas do app. */
  async function forget() {
    creds = data = null;
    write('group', null);
    write('groupData', null);
    out.clear();
    write('groupOut', null);
    for (const a of await listAudio()) await deleteAudio(a.id);
    for (const s of await listSongs()) if (s.fromGroup) await removeSong(s.id);
    onSongs();
  }
  async function removeSong(id) {
    for (const t of await listTakes(id)) await deleteTake(id, t.voice);
    await deleteSong(id);
  }

  const keepOut = (id, yes = true) => { if (yes) out.add(id); else out.delete(id); write('groupOut', [...out]); };
  const putSong = ({ fromGroup, ...song }) => api('PUT', `songs/${encodeURIComponent(song.id)}`, { body: JSON.stringify(song) });
  /** A música que o regente escolheu fica disponível para todos. Se falhar, tenta de novo na próxima atualização. */
  async function shareChosen() {
    const song = current();
    shareError = '';
    if (!data?.leader || inGroup(song.id) || out.has(song.id)) return false;
    try { await putSong(song); } catch (e) { shareError = e.message; return false; }
    if (!data) return false;
    data.songs.push({ id: song.id, title: song.title });
    write('groupData', data);
    return true;
  }
  /** Para o regente: como está a música escolhida. Vazio para os outros e para as que já vêm no app. */
  function songNote() {
    const { id } = current();
    if (!data?.leader || builtIn.some((s) => s.id === id)) return '';
    if (inGroup(id)) return 'No grupo: todos podem treinar esta música.';
    if (out.has(id)) return 'Só neste aparelho: você tirou esta música do grupo.';
    return shareError ? `Ainda não chegou ao grupo: ${shareError} O app vai tentar de novo.` : 'Mandando para o grupo…';
  }

  /** Busca a situação do grupo e deixa as músicas e os áudios guardados iguais aos da central. Uma busca por vez. */
  let queue = Promise.resolve();
  const refresh = () => (queue = queue.catch(() => {}).then(update).catch((e) => { shareError = e.message; throw e; }));
  async function update() {
    if (!creds) return null;
    const mine = creds;
    const fresh = await (await api('GET', 'group')).json();
    if (creds !== mine) return null;
    data = fresh;
    write('groupData', data);
    const live = new Set(data.takes.map((t) => t.id));
    for (const a of await listAudio()) if (!live.has(a.id)) await deleteAudio(a.id);
    const local = await listSongs();
    let changed = await shareChosen();
    for (const s of local) if (s.fromGroup && !data.songs.some((x) => x.id === s.id)) { await removeSong(s.id); changed = true; }
    for (const s of data.songs) {
      if (local.some((x) => x.id === s.id)) continue;
      await saveSong({ ...await (await api('GET', `songs/${encodeURIComponent(s.id)}`)).json(), fromGroup: true });
      changed = true;
    }
    if (changed) onSongs();
    return data;
  }

  const inGroup = (songId) => !!data && (builtIn.some((s) => s.id === songId) || data.songs.some((s) => s.id === songId));
  const takesOf = (songId) => (data?.takes ?? []).filter((t) => t.song === songId)
    .map((t) => ({ ...t, mine: t.member === data.me, person: data.members.find((m) => m.id === t.member)?.name ?? '' }));
  async function send(take) {
    const { song, voice, rate, pcm, delay, nudge, gain, percent } = take;
    const info = { codec: CODEC, song, voice, rate, samples: pcm.length, delay, nudge, gain, percent };
    await api('POST', 'takes', { body: compress(pcm), headers: { 'X-Take': encodeURIComponent(JSON.stringify(info)) } });
    await refresh().catch(() => { /* foi enviada; a lista se acerta na próxima vez */ });
  }
  /** Baixa (uma vez só) e descomprime uma gravação. */
  async function audio(take) {
    let saved = (await listAudio()).find((a) => a.id === take.id);
    if (!saved) {
      saved = { id: take.id, data: new Uint8Array(await (await api('GET', `takes/${take.id}`)).arrayBuffer()) };
      if (saved.data.length !== Math.ceil(take.samples / 2)) throw new Error('Uma gravação chegou incompleta. Tente de novo.');
      await saveAudio(saved).catch(() => { /* sem espaço: baixa de novo na próxima vez */ });
    }
    return expand(saved.data, take.samples);
  }
  const nudge = (id, value) => api('PATCH', `takes/${id}`, { json: { nudge: value } });
  const removeTake = async (id) => { await api('DELETE', `takes/${id}`); await refresh(); };
  const shareSong = async (song) => { await putSong(song); keepOut(song.id, false); await refresh(); };
  const unshareSong = async (id) => { keepOut(id); await api('DELETE', `songs/${encodeURIComponent(id)}`); await refresh(); };

  // ---------- tela ----------
  const problem = (text = '') => { $('g-problem').textContent = text; };
  const act = async (button, action) => {
    problem();
    button.disabled = true;
    try { await action(); } catch (e) { console.warn(e); problem(e.message); } finally { button.disabled = false; }
  };
  const inviteLink = () => `${location.origin}/#convite=${creds.invite}`;
  const PRIVACY = 'Todos do grupo vão poder ouvir as gravações que você enviar. Nada é enviado sem você tocar em “Enviar”, e você pode apagar as suas quando quiser.';

  async function show() {
    $('home').hidden = true;
    $('group').hidden = false;
    problem();
    paint();
    if (creds) { try { await refresh(); } catch (e) { problem(e.message); } paint(); }
  }
  function paint() {
    if ($('group').hidden) return;
    $('g-title').textContent = data?.name ?? 'Meu grupo';
    $('g-body').replaceChildren(...(creds ? inside() : pending?.key ? create() : pending?.invite ? enter() : outside()));
  }
  function outside() {
    const link = el('input', { type: 'text', autocomplete: 'off', placeholder: 'https://…' });
    const go = el('button', { className: 'primary', textContent: 'Continuar' });
    go.onclick = () => { problem(); if (!open(link.value)) problem('Este não parece um link de convite. Copie o link inteiro.'); };
    return [el('p', { textContent: 'Para ouvir a sua voz junto com a dos outros, abra o link de convite que o regente mandou.' }),
      el('label', {}, 'Ou cole o link aqui', link), go];
  }
  function enter() {
    const title = el('h2', { textContent: 'Você foi convidado para um grupo' });
    const { invite } = pending;
    api('POST', 'invite', { json: { invite }, token: null }).then((r) => r.json())
      .then((g) => { title.textContent = `Entrar em “${g.group}”`; }).catch((e) => problem(e.message));
    const name = el('input', { type: 'text', autocomplete: 'given-name', maxLength: 40 });
    const go = el('button', { className: 'primary', textContent: 'Entrar no grupo' });
    go.onclick = () => act(go, async () => joined({ ...await (await api('POST', 'join', { json: { invite, name: name.value }, token: null })).json(), invite }));
    return [title, el('label', {}, 'Seu nome', name), el('p', { className: 'soft', textContent: PRIVACY }), go];
  }
  function create() {
    const { key } = pending;
    const group = el('input', { type: 'text', autocomplete: 'off', maxLength: 40 });
    const name = el('input', { type: 'text', autocomplete: 'given-name', maxLength: 40 });
    const go = el('button', { className: 'primary', textContent: 'Criar grupo' });
    go.onclick = () => act(go, async () => joined(await (await api('POST', 'groups', { json: { key, group: group.value, name: name.value }, token: null })).json()));
    return [el('h2', { textContent: 'Criar um grupo' }), el('label', {}, 'Nome do grupo', group), el('label', {}, 'Seu nome', name), el('p', { className: 'soft', textContent: PRIVACY }), go];
  }
  async function joined(c) {
    creds = { token: c.token, member: c.member, invite: c.invite };
    write('group', creds);
    pending = null;
    navigator.storage?.persist?.().catch(() => {});
    await refresh();
    paint();
  }
  function inside() {
    if (!data) return [el('p', { className: 'soft', textContent: 'Carregando o grupo…' })];
    const out = [];
    if (creds.invite) {
      const share = el('button', { className: 'primary', textContent: 'Convidar pessoas' });
      const note = el('p', { className: 'soft', textContent: 'Mande o link só para quem é do grupo: quem tiver o link consegue entrar.' });
      share.onclick = () => act(share, async () => {
        const message = { title: 'Treino de Vozes', text: `Entre no grupo “${data.name}” para cantarmos juntos:`, url: inviteLink() };
        if (navigator.share) { try { await navigator.share(message); return; } catch (e) { if (e.name === 'AbortError') return; } }
        try { await navigator.clipboard.writeText(message.url); note.textContent = 'Link copiado. Cole na conversa do grupo.'; } catch { note.textContent = message.url; }
      });
      out.push(share, note);
    }
    out.push(el('h2', { textContent: 'Integrantes' }), el('ul', { className: 'people' }, ...data.members.map((m) => {
      const n = data.takes.filter((t) => t.member === m.id).length;
      const li = el('li', {}, el('span', {}, m.id === data.me ? `${m.name} (você)` : m.name,
        el('small', { textContent: `${m.leader ? 'Regente, ' : ''}${n === 1 ? '1 gravação' : `${n} gravações`}` })));
      if (data.leader && m.id !== data.me) {
        const b = sure('Tirar', 'Tirar e apagar as gravações?', () => act(b, async () => { await api('DELETE', `members/${m.id}`); await refresh(); paint(); }));
        b.className = 'text';
        b.ariaLabel = `Tirar ${m.name} do grupo`;
        li.append(b);
      }
      return li;
    })));
    if (data.leader) {
      const renew = sure('Trocar o link de convite', 'O link antigo deixa de valer. Trocar?', () => act(renew, async () => {
        creds.invite = (await (await api('POST', 'new-invite')).json()).invite;
        write('group', creds);
        paint();
      }));
      const end = sure('Apagar o grupo', 'Apagar todas as gravações, de todos?', () => act(end, async () => { await api('DELETE', 'group'); await forget(); paint(); }));
      out.push(renew, end);
    } else {
      const leave = sure('Sair do grupo', 'Sair e apagar as suas gravações do grupo?', () => act(leave, async () => { await api('DELETE', `members/${data.me}`); await forget(); paint(); }));
      out.push(leave);
    }
    return out;
  }
  /** Reconhece um link de convite ou de regente. */
  function open(link) {
    const m = /#(convite|regente)=([\w-]{10,80})/.exec(link);
    if (!m) return false;
    pending = m[1] === 'convite' ? { invite: m[2] } : { key: m[2] };
    show();
    if (creds) problem(pending.invite === creds.invite ? '' : 'Você já está neste grupo. Para entrar em outro, saia dele primeiro.');
    return true;
  }
  function hide() { $('group').hidden = true; pending = null; }
  $('g-back').onclick = () => { hide(); goHome(); };
  $('open-group').onclick = show;

  return { open, refresh, send, audio, nudge, removeTake, shareSong, unshareSong, keepOut, isOut: (id) => out.has(id), songNote, inGroup, takesOf, get data() { return data; } };
}
