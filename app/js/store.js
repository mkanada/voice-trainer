// Gravações guardadas só neste aparelho (IndexedDB). Uma por voz de cada música.
const open = () => new Promise((ok, fail) => {
  const r = indexedDB.open('treino', 1);
  r.onupgradeneeded = () => r.result.createObjectStore('takes', { keyPath: ['song', 'voice'] });
  r.onsuccess = () => ok(r.result);
  r.onerror = () => fail(r.error);
});
async function run(mode, action) {
  const db = await open();
  try {
    return await new Promise((ok, fail) => {
      const tx = db.transaction('takes', mode);
      const req = action(tx.objectStore('takes'));
      tx.oncomplete = () => ok(req.result);
      tx.onerror = tx.onabort = () => fail(tx.error);
    });
  } finally { db.close(); }
}
export const saveTake = (take) => {
  navigator.storage?.persist?.().catch(() => {}); // pede ao navegador para não apagar sozinho
  return run('readwrite', (s) => s.put(take));
};
export const deleteTake = (song, voice) => run('readwrite', (s) => s.delete([song, voice]));
export const listTakes = async (song) => (await run('readonly', (s) => s.getAll())).filter((t) => t.song === song);
