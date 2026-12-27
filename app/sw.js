// Cada versão do app fica guardada inteira, separada das outras: abre na hora e sem internet, sem misturar arquivos.
// Quem procura e aplica a versão nova é o js/pwa.js. As linhas VERSION e FILES são escritas por tools/versao.mjs.
const VERSION = '97213736a6';
const FILES = ["icons/icon-192.png","icons/icon-512.png","icons/icon.svg","./","js/app.js","js/audio.js","js/bank.js","js/codec.js","js/ensemble.js","js/group.js","js/key.js","js/lesson.js","js/musicxml.js","js/pitch.js","js/pulse.js","js/pwa.js","js/recording.js","js/roll.js","js/scoring.js","js/songs.js","js/sound.js","js/soundfont.js","js/stanzas.js","js/store.js","js/trainer.js","js/worklet.js","manifest.webmanifest","songs/noite-feliz.json","style.css","vendor/spessasynth.LICENSE","vendor/spessasynth.js"];
const CACHE = `treino-${VERSION}`;
const DEV = location.hostname === 'localhost'; // no desenvolvimento, sempre o arquivo do disco

self.addEventListener('install', (e) => e.waitUntil(
  caches.open(CACHE).then((c) => c.addAll(FILES.map((f) => new Request(f, { cache: 'reload' })))),
));
self.addEventListener('activate', (e) => e.waitUntil((async () => {
  for (const k of await caches.keys()) if (k.startsWith('treino-') && k !== CACHE) await caches.delete(k);
  await self.clients.claim();
})()));
self.addEventListener('message', (e) => { if (e.data === 'atualizar') self.skipWaiting(); });
self.addEventListener('fetch', (e) => {
  if (DEV || e.request.method !== 'GET' || new URL(e.request.url).origin !== location.origin || new URL(e.request.url).pathname.startsWith('/api/')) return;
  e.respondWith((async () => {
    const cache = await caches.open(CACHE);
    const saved = await cache.match(e.request.mode === 'navigate' ? './' : e.request, { ignoreSearch: true });
    return saved || fetch(e.request);
  })());
});
