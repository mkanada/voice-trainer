// Instalação na tela inicial e atualização automática.
const $ = (id) => document.getElementById(id);

// ---------- instalar ----------
const installed = matchMedia('(display-mode: standalone)').matches || navigator.standalone === true;
let offer = null;
addEventListener('beforeinstallprompt', (e) => {
  e.preventDefault();
  offer = e;
  $('install').hidden = false;
});
addEventListener('appinstalled', () => { $('install').hidden = true; });
$('install-now').onclick = async () => {
  const o = offer;
  offer = null; // o navegador só deixa usar cada convite uma vez
  $('install').hidden = true;
  await o?.prompt();
};
// O iPhone não tem convite: só dá para explicar o caminho.
$('install-ios').hidden = installed || !/iPhone|iPad|iPod/.test(navigator.userAgent);

// ---------- atualizar ----------
let registration = null;
let changed = false; // outra janela já trocou a versão
let reloading = false;

/** Só troca de versão na tela inicial, para nunca interromper um treino nem perder uma gravação. */
export function applyUpdate() {
  if (reloading || $('home').hidden || document.querySelector('dialog[open]')) return;
  if (changed) { reloading = true; location.reload(); } else registration?.waiting?.postMessage('atualizar');
}
const check = () => registration?.update().catch(() => { /* sem internet: tenta na próxima */ });

export async function startUpdates() {
  const sw = navigator.serviceWorker;
  if (!sw) return;
  let controlled = !!sw.controller;
  sw.addEventListener('controllerchange', () => {
    // Na primeira visita não há versão antiga para trocar.
    if (controlled) { changed = true; applyUpdate(); }
    controlled = true;
  });
  try { registration = await sw.register('sw.js', { updateViaCache: 'none' }); } catch (e) { console.warn(e); return; }
  const follow = (worker) => worker?.addEventListener('statechange', () => { if (worker.state === 'installed') applyUpdate(); });
  follow(registration.installing);
  registration.addEventListener('updatefound', () => follow(registration.installing));
  applyUpdate();
  check();
  addEventListener('online', check);
  document.addEventListener('visibilitychange', () => { if (!document.hidden) { applyUpdate(); check(); } });
  setInterval(check, 30 * 60 * 1000);
}
