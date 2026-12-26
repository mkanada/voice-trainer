// Guardado só neste aparelho (IndexedDB): gravações, uma por voz de cada música, e músicas importadas.
const open = () => new Promise((ok, fail) => {
  const r = indexedDB.open('treino', 3);
  r.onupgradeneeded = ({ oldVersion }) => {
    if (oldVersion < 1) r.result.createObjectStore('takes', { keyPath: ['song', 'voice'] });
    if (oldVersion < 2) r.result.createObjectStore('songs', { keyPath: 'id' });
    if (oldVersion < 3) r.result.createObjectStore('audio', { keyPath: 'id' }); // baixadas do grupo
  };
  r.onsuccess = () => ok(r.result);
  r.onerror = () => fail(r.error);
});
async function run(store, mode, action) {
  const db = await open();
  try {
    return await new Promise((ok, fail) => {
      const tx = db.transaction(store, mode);
      const req = action(tx.objectStore(store));
      tx.oncomplete = () => ok(req.result);
      tx.onerror = tx.onabort = () => fail(tx.error);
    });
  } finally { db.close(); }
}
const keep = () => navigator.storage?.persist?.().catch(() => {}); // pede ao navegador para não apagar sozinho
export const saveTake = (take) => {
  keep();
  return run('takes', 'readwrite', (s) => s.put(take));
};
export const deleteTake = (song, voice) => run('takes', 'readwrite', (s) => s.delete([song, voice]));
export const listTakes = async (song) => (await run('takes', 'readonly', (s) => s.getAll())).filter((t) => t.song === song);
export const saveSong = (song) => { keep(); return run('songs', 'readwrite', (s) => s.put(song)); };
export const deleteSong = (id) => run('songs', 'readwrite', (s) => s.delete(id));
export const listSongs = async () => (await run('songs', 'readonly', (s) => s.getAll())).sort((a, b) => a.title.localeCompare(b.title));
export const saveAudio = (audio) => run('audio', 'readwrite', (s) => s.put(audio));
export const deleteAudio = (id) => run('audio', 'readwrite', (s) => s.delete(id));
export const listAudio = () => run('audio', 'readonly', (s) => s.getAll());
