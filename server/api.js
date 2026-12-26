// Central de gravações: grupos, integrantes, músicas e áudios. O áudio fica no R2; o resto, no D1.
// Quem não tem convite não entra; quem não tem a chave do regente não cria grupo.
const MAX_AUDIO = 12e6;       // ~8 min no formato do app
const MAX_SONG = 500e3;
const MAX_TOTAL = 9e9;        // para nunca passar dos 10 GB grátis do R2
const MAX_GROUPS = 20;
const MAX_MEMBERS = 12;
const MAX_SONGS = 100;
const BUILT_IN = ['noite-feliz'];

class Refuse extends Error { constructor(status, message) { super(message); this.status = status; } }
const json = (data, status = 200) => Response.json(data, { status, headers: { 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff' } });
const secret = () => btoa(String.fromCharCode(...crypto.getRandomValues(new Uint8Array(24)))).replaceAll('+', '-').replaceAll('/', '_');
const hash = async (text) => [...new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text)))].map((b) => b.toString(16).padStart(2, '0')).join('');
const key = (group, take) => `${group}/${take}`;

function text(value, what, max = 40) {
  const t = typeof value === 'string' ? value.replace(/\s+/g, ' ').trim() : '';
  if (!t) throw new Refuse(400, `Escreva ${what}.`);
  if (t.length > max) throw new Refuse(400, `Use no máximo ${max} letras para ${what}.`);
  return t;
}
const slug = (value) => {
  if (typeof value !== 'string' || !/^[\p{L}\p{N}_-]{1,60}$/u.test(value)) throw new Refuse(400, 'Pedido inválido.');
  return value;
};
const number = (value, min, max) => {
  if (typeof value !== 'number' || !(value >= min && value <= max)) throw new Refuse(400, 'Gravação inválida.');
  return value;
};
async function body(request) {
  try { const b = await request.json(); if (b && typeof b === 'object') return b; } catch { /* cai no erro abaixo */ }
  throw new Refuse(400, 'Pedido inválido.');
}
async function bytes(request, max, message) {
  if (Number(request.headers.get('Content-Length')) > max) throw new Refuse(413, message);
  const data = await request.arrayBuffer();
  if (data.byteLength > max) throw new Refuse(413, message);
  return data;
}

async function signIn(request, db) {
  const token = request.headers.get('Authorization')?.match(/^Bearer ([\w-]{20,60})$/)?.[1];
  const me = token && await db.prepare('SELECT id, group_id, name, leader FROM members WHERE token_hash = ?').bind(await hash(token)).first();
  if (!me) throw new Refuse(401, 'Você não faz mais parte deste grupo.');
  return me;
}
const leaderOnly = (me) => { if (!me.leader) throw new Refuse(403, 'Só o regente pode fazer isso.'); };
async function erase(env, group, ids) {
  for (let i = 0; i < ids.length; i += 500) await env.AUDIO.delete(ids.slice(i, i + 500).map((id) => key(group, id)));
}
async function join(db, group, name, leader) {
  const token = secret();
  const id = crypto.randomUUID();
  // A contagem vai no mesmo comando, para dois convites ao mesmo tempo não passarem do limite.
  const r = await db.prepare(`INSERT INTO members (id, group_id, name, leader, token_hash, created_at)
    SELECT ?1, ?2, ?3, ?4, ?5, ?6 WHERE (SELECT COUNT(*) FROM members WHERE group_id = ?2) < ${MAX_MEMBERS}`)
    .bind(id, group, name, leader ? 1 : 0, await hash(token), Date.now()).run();
  if (!r.meta.changes) throw new Refuse(409, `O grupo já tem ${MAX_MEMBERS} integrantes.`);
  return { token, member: id };
}
async function invited(db, code) {
  const g = typeof code === 'string' && await db.prepare('SELECT id, name FROM groups WHERE invite_hash = ?').bind(await hash(code)).first();
  if (!g) throw new Refuse(404, 'Este convite não vale mais. Peça outro ao regente.');
  return g;
}

const routes = {
  // ---------- sem entrar ----------
  async 'POST groups'({ request, env, db }) {
    const b = await body(request);
    if (!env.REGENTE_KEY || typeof b.key !== 'string' || await hash(b.key) !== await hash(env.REGENTE_KEY)) throw new Refuse(403, 'Este link de regente não vale.');
    const name = text(b.group, 'o nome do grupo');
    const person = text(b.name, 'o seu nome');
    if (await db.prepare('SELECT COUNT(*) AS n FROM groups').first('n') >= MAX_GROUPS) throw new Refuse(409, 'A central já tem o máximo de grupos.');
    const id = crypto.randomUUID();
    const invite = secret();
    await db.prepare('INSERT INTO groups (id, name, invite_hash, created_at) VALUES (?, ?, ?, ?)').bind(id, name, await hash(invite), Date.now()).run();
    return json({ ...await join(db, id, person, true), invite }, 201);
  },
  async 'POST invite'({ request, db }) { return json({ group: (await invited(db, (await body(request)).invite)).name }); },
  async 'POST join'({ request, db }) {
    const b = await body(request);
    const g = await invited(db, b.invite);
    return json(await join(db, g.id, text(b.name, 'o seu nome'), false), 201);
  },

  // ---------- grupo ----------
  async 'GET group'({ me, db }) {
    const [g, members, songs, takes] = await db.batch([
      db.prepare('SELECT name FROM groups WHERE id = ?').bind(me.group_id),
      db.prepare('SELECT id, name, leader FROM members WHERE group_id = ? ORDER BY created_at').bind(me.group_id),
      db.prepare('SELECT id, title FROM songs WHERE group_id = ? ORDER BY title').bind(me.group_id),
      db.prepare('SELECT id, member_id, song, voice, info, created_at FROM takes WHERE group_id = ? ORDER BY created_at').bind(me.group_id),
    ]);
    return json({
      name: g.results[0].name, me: me.id, leader: !!me.leader,
      members: members.results.map((m) => ({ ...m, leader: !!m.leader })), songs: songs.results,
      takes: takes.results.map(({ info, member_id: member, created_at: date, ...t }) => ({ ...t, member, date, ...JSON.parse(info) })),
    });
  },
  async 'DELETE group'({ me, env, db }) {
    leaderOnly(me);
    const { results } = await db.prepare('SELECT id FROM takes WHERE group_id = ?').bind(me.group_id).all();
    await erase(env, me.group_id, results.map((t) => t.id));
    await db.prepare('DELETE FROM groups WHERE id = ?').bind(me.group_id).run();
    return json({});
  },
  async 'POST new-invite'({ me, db }) {
    leaderOnly(me);
    const invite = secret();
    await db.prepare('UPDATE groups SET invite_hash = ? WHERE id = ?').bind(await hash(invite), me.group_id).run();
    return json({ invite });
  },
  async 'DELETE members'({ me, env, db, id }) {
    if (id !== me.id) leaderOnly(me);
    else if (me.leader) throw new Refuse(409, 'O regente não sai do grupo: apague o grupo.');
    const { results } = await db.prepare('SELECT id FROM takes WHERE member_id = ? AND group_id = ?').bind(id, me.group_id).all();
    await erase(env, me.group_id, results.map((t) => t.id));
    await db.prepare('DELETE FROM members WHERE id = ? AND group_id = ?').bind(id, me.group_id).run();
    return json({});
  },

  // ---------- músicas ----------
  async 'PUT songs'({ request, me, db, id }) {
    leaderOnly(me);
    slug(id);
    if (BUILT_IN.includes(id)) throw new Refuse(409, 'Esta música já vem no app.');
    const data = new TextDecoder().decode(await bytes(request, MAX_SONG, 'Esta música é grande demais.'));
    let song;
    try { song = JSON.parse(data); } catch { /* cai no erro abaixo */ }
    if (song?.format !== 1 || song.id !== id || !Array.isArray(song.voices) || !song.voices.length || !Array.isArray(song.phrases)) throw new Refuse(400, 'Música inválida.');
    const title = text(song.title, 'o nome da música', 200);
    const r = await db.prepare(`INSERT INTO songs (group_id, id, title, data) SELECT ?1, ?2, ?3, ?4
      WHERE (SELECT COUNT(*) FROM songs WHERE group_id = ?1 AND id <> ?2) < ${MAX_SONGS}
      ON CONFLICT (group_id, id) DO UPDATE SET title = ?3, data = ?4`).bind(me.group_id, id, title, data).run();
    if (!r.meta.changes) throw new Refuse(409, `O grupo já tem ${MAX_SONGS} músicas.`);
    return json({});
  },
  async 'GET songs'({ me, db, id }) {
    const data = await db.prepare('SELECT data FROM songs WHERE group_id = ? AND id = ?').bind(me.group_id, id).first('data');
    if (!data) throw new Refuse(404, 'Esta música saiu do grupo.');
    return json(JSON.parse(data));
  },
  async 'DELETE songs'({ me, env, db, id }) {
    leaderOnly(me);
    const { results } = await db.prepare('SELECT id FROM takes WHERE group_id = ? AND song = ?').bind(me.group_id, id).all();
    await erase(env, me.group_id, results.map((t) => t.id));
    await db.batch([
      db.prepare('DELETE FROM takes WHERE group_id = ? AND song = ?').bind(me.group_id, id),
      db.prepare('DELETE FROM songs WHERE group_id = ? AND id = ?').bind(me.group_id, id),
    ]);
    return json({});
  },

  // ---------- gravações ----------
  async 'POST takes'({ request, me, env, db }) {
    let t;
    try { t = JSON.parse(decodeURIComponent(request.headers.get('X-Take'))); } catch { /* cai no erro abaixo */ }
    if (!t || t.codec !== 'adpcm1') throw new Refuse(400, 'Gravação inválida. Atualize o app.');
    const song = slug(t.song);
    const voice = slug(t.voice);
    const info = JSON.stringify({
      codec: t.codec, rate: number(t.rate, 8000, 192000), samples: number(t.samples, 1, 1e9),
      delay: number(t.delay, -1, 3), nudge: number(t.nudge, -1, 1), gain: number(t.gain, 0, 100), percent: number(t.percent, 0, 100),
    });
    if (!BUILT_IN.includes(song) && !await db.prepare('SELECT 1 FROM songs WHERE group_id = ? AND id = ?').bind(me.group_id, song).first()) {
      throw new Refuse(409, 'Esta música não está no grupo. Peça ao regente para mandá-la.');
    }
    const data = await bytes(request, MAX_AUDIO, 'Esta gravação é longa demais para enviar.');
    if (data.byteLength !== Math.ceil(t.samples / 2)) throw new Refuse(400, 'A gravação chegou incompleta. Tente de novo.');
    if (await db.prepare('SELECT COALESCE(SUM(bytes), 0) AS n FROM takes').first('n') + data.byteLength > MAX_TOTAL) throw new Refuse(507, 'A central está cheia. Avise o regente.');

    const id = crypto.randomUUID();
    await env.AUDIO.put(key(me.group_id, id), data);
    try {
      const old = await db.prepare('SELECT id FROM takes WHERE member_id = ? AND song = ? AND voice = ?').bind(me.id, song, voice).first('id');
      await db.batch([
        db.prepare('DELETE FROM takes WHERE member_id = ? AND song = ? AND voice = ?').bind(me.id, song, voice),
        db.prepare('INSERT INTO takes (id, group_id, member_id, song, voice, info, bytes, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)')
          .bind(id, me.group_id, me.id, song, voice, info, data.byteLength, Date.now()),
      ]);
      if (old) await erase(env, me.group_id, [old]);
    } catch (e) {
      await erase(env, me.group_id, [id]); // não deixa áudio sem dono
      throw e;
    }
    return json({ id }, 201);
  },
  async 'GET takes'({ me, env, db, id }) {
    const mine = await db.prepare('SELECT 1 FROM takes WHERE id = ? AND group_id = ?').bind(id, me.group_id).first();
    const file = mine && await env.AUDIO.get(key(me.group_id, id));
    if (!file) throw new Refuse(404, 'Esta gravação foi apagada.');
    return new Response(file.body, { headers: { 'Content-Type': 'application/octet-stream', 'Cache-Control': 'private, no-store', 'X-Content-Type-Options': 'nosniff' } });
  },
  async 'PATCH takes'({ request, me, db, id }) {
    const nudge = number((await body(request)).nudge, -1, 1);
    const r = await db.prepare("UPDATE takes SET info = json_set(info, '$.nudge', ?1) WHERE id = ?2 AND group_id = ?3 AND (member_id = ?4 OR ?5 = 1)")
      .bind(nudge, id, me.group_id, me.id, me.leader).run();
    if (!r.meta.changes) throw new Refuse(404, 'Só dá para acertar a sua própria gravação.');
    return json({});
  },
  async 'DELETE takes'({ me, env, db, id }) {
    const r = await db.prepare('DELETE FROM takes WHERE id = ?1 AND group_id = ?2 AND (member_id = ?3 OR ?4 = 1)').bind(id, me.group_id, me.id, me.leader).run();
    if (!r.meta.changes) throw new Refuse(404, 'Só dá para apagar a sua própria gravação.');
    await erase(env, me.group_id, [id]);
    return json({});
  },
};
const OPEN = ['POST groups', 'POST invite', 'POST join'];
const WITH_ID = ['DELETE members', 'PUT songs', 'GET songs', 'DELETE songs', 'GET takes', 'PATCH takes', 'DELETE takes'];

export default {
  async fetch(request, env) {
    try {
      const [, api, name, id, extra] = new URL(request.url).pathname.split('/');
      const route = `${request.method} ${name}`;
      if (api !== 'api' || !Object.hasOwn(routes, route) || extra !== undefined || WITH_ID.includes(route) !== !!id) throw new Refuse(404, 'Endereço inexistente.');
      const db = env.DB;
      const me = OPEN.includes(route) ? null : await signIn(request, db);
      return await routes[route]({ request, env, db, me, id: id && decodeURIComponent(id) });
    } catch (e) {
      if (e instanceof Refuse) return json({ error: e.message }, e.status);
      console.error(e);
      return json({ error: 'A central teve um problema. Tente de novo em instantes.' }, 500);
    }
  },
};
