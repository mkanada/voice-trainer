// Testa a central rodando neste computador: npm run test:central
import { spawn, execFileSync } from 'node:child_process';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import assert from 'node:assert/strict';

const dir = mkdtempSync(join(tmpdir(), 'central-'));
const port = 5311;
const wrangler = ['--yes', 'wrangler@4'];
execFileSync('npx', [...wrangler, 'd1', 'migrations', 'apply', 'DB', '--local', '--persist-to', dir], { stdio: 'pipe', env: { ...process.env, CI: '1' } });
const server = spawn('npx', [...wrangler, 'dev', '--port', port, '--persist-to', dir, '--var', 'REGENTE_KEY:chave-de-teste', '--show-interactive-dev-session=false'], { stdio: 'pipe', detached: true });
let log = '';
server.stdout.on('data', (d) => { log += d; });
server.stderr.on('data', (d) => { log += d; });

const call = async (method, path, { token, json, body, headers = {} } = {}) => {
  const r = await fetch(`http://127.0.0.1:${port}/api/${path}`, { method, body: json ? JSON.stringify(json) : body, headers: { ...(token && { Authorization: `Bearer ${token}` }), ...headers } });
  const type = r.headers.get('content-type') ?? '';
  return { status: r.status, data: type.includes('json') ? await r.json() : new Uint8Array(await r.arrayBuffer()) };
};
const ok = async (...a) => { const r = await call(...a); assert.ok(r.status < 300, `${a[0]} ${a[1]}: ${r.status} ${JSON.stringify(r.data)}`); return r.data; };
const no = async (status, ...a) => { const r = await call(...a); assert.equal(r.status, status, `${a[0]} ${a[1]}: ${r.status} ${JSON.stringify(r.data)}`); return r.data; };
const take = (o = {}, size = 500) => ({
  body: new Uint8Array(size).fill(7),
  headers: { 'X-Take': encodeURIComponent(JSON.stringify({ codec: 'adpcm1', song: 'noite-feliz', voice: 'soprano', rate: 48000, samples: size * 2, delay: .05, nudge: .01, gain: 3, percent: 90, ...o })) },
});

try {
  for (let i = 0; ; i++) {
    try { await fetch(`http://127.0.0.1:${port}/api/x`); break; } catch { if (i > 120) throw new Error(`não subiu:\n${log}`); await new Promise((r) => setTimeout(r, 500)); }
  }
  assert.equal((await fetch(`http://127.0.0.1:${port}/js/app.js`)).status, 200);
  await no(404, 'GET', 'nada'); await no(404, 'GET', 'toString'); await no(401, 'GET', 'group');
  await no(403, 'POST', 'groups', { json: { key: 'errada', group: 'G', name: 'Ana' } });
  await no(403, 'POST', 'groups', { json: { group: 'G', name: 'Ana' } });
  await no(400, 'POST', 'groups', { json: { key: 'chave-de-teste', group: ' ', name: 'Ana' } });
  const ana = await ok('POST', 'groups', { json: { key: 'chave-de-teste', group: 'Quarteto', name: 'Ana' } });
  const rui = await ok('POST', 'groups', { json: { key: 'chave-de-teste', group: 'Outro', name: 'Rui' } });
  assert.deepEqual(await ok('POST', 'invite', { json: { invite: ana.invite } }), { group: 'Quarteto' });
  await no(404, 'POST', 'join', { json: { invite: 'x', name: 'Zé' } });
  const bia = await ok('POST', 'join', { json: { invite: ana.invite, name: 'Bia' } });

  // músicas
  const song = { format: 1, id: 'minha-1', title: 'Hino', voices: [{ id: 'baixo', name: 'Baixo', notes: [] }], phrases: [] };
  await no(409, 'POST', 'takes', { token: bia.token, ...take({ song: 'minha-1' }) });
  await no(403, 'PUT', 'songs/minha-1', { token: bia.token, json: song });
  await no(400, 'PUT', 'songs/outra', { token: ana.token, json: song });
  await ok('PUT', 'songs/minha-1', { token: ana.token, json: song });
  assert.deepEqual(await ok('GET', 'songs/minha-1', { token: bia.token }), song);
  await no(404, 'GET', 'songs/minha-1', { token: rui.token });

  // gravações
  const { id } = await ok('POST', 'takes', { token: bia.token, ...take() });
  await no(400, 'POST', 'takes', { token: bia.token, ...take({ samples: 9000 }) });
  await no(400, 'POST', 'takes', { token: bia.token, ...take({ gain: 'x' }) });
  await no(400, 'POST', 'takes', { token: bia.token, ...take({ voice: '../x' }) });
  await no(413, 'POST', 'takes', { token: bia.token, ...take({}, 12000001) });
  assert.equal((await ok('GET', `takes/${id}`, { token: ana.token })).length, 500);
  await no(404, 'GET', `takes/${id}`, { token: rui.token }); await no(401, 'GET', `takes/${id}`);
  await no(404, 'DELETE', `takes/${id}`, { token: rui.token });
  await ok('PATCH', `takes/${id}`, { token: bia.token, json: { nudge: -.05 } });
  await no(404, 'PATCH', `takes/${id}`, { token: rui.token, json: { nudge: 0 } });
  let g = await ok('GET', 'group', { token: ana.token });
  assert.equal(g.takes.length, 1); assert.equal(g.takes[0].nudge, -.05); assert.equal(g.takes[0].member, bia.member); assert.ok(g.leader);
  assert.ok(!JSON.stringify(g).includes('hash'));
  const again = await ok('POST', 'takes', { token: bia.token, ...take({}, 600) }); // regravar troca
  await no(404, 'GET', `takes/${id}`, { token: bia.token });
  const anas = await ok('POST', 'takes', { token: ana.token, ...take({ voice: 'baixo' }) });
  await no(404, 'DELETE', `takes/${anas.id}`, { token: bia.token });
  await ok('DELETE', `takes/${again.id}`, { token: ana.token }); // o regente apaga qualquer uma

  // sair, remover, trocar convite, apagar
  await ok('POST', 'takes', { token: bia.token, ...take({ song: 'minha-1', voice: 'baixo' }) });
  await ok('DELETE', 'songs/minha-1', { token: ana.token });
  assert.equal((await ok('GET', 'group', { token: ana.token })).takes.length, 1);
  await no(403, 'DELETE', `members/${ana.member}`, { token: bia.token }); await no(409, 'DELETE', `members/${ana.member}`, { token: ana.token });
  await no(403, 'POST', 'new-invite', { token: bia.token });
  const { invite } = await ok('POST', 'new-invite', { token: ana.token });
  await no(404, 'POST', 'join', { json: { invite: ana.invite, name: 'Zé' } });
  for (let i = 0; i < 10; i++) await ok('POST', 'join', { json: { invite, name: `P${i}` } });
  await no(409, 'POST', 'join', { json: { invite, name: 'Demais' } });
  const last = await ok('POST', 'takes', { token: bia.token, ...take() });
  await ok('DELETE', `members/${bia.member}`, { token: bia.token });
  await no(401, 'GET', 'group', { token: bia.token }); await no(404, 'GET', `takes/${last.id}`, { token: ana.token });
  await no(403, 'DELETE', 'group', { token: (await ok('POST', 'join', { json: { invite, name: 'Leo' } })).token });
  await ok('DELETE', 'group', { token: ana.token }); await no(401, 'GET', 'group', { token: ana.token });
  assert.equal((await ok('GET', 'group', { token: rui.token })).name, 'Outro');
  console.log('Central: tudo certo');
} catch (e) { console.error(log.slice(-1500)); throw e; } finally {
  process.kill(-server.pid, 'SIGTERM');
  await new Promise((r) => setTimeout(r, 800));
  rmSync(dir, { recursive: true, force: true });
}
