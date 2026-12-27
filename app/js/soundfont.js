// Qual soundfont o app usa: a que vem com ele (TimGM6mb) ou uma do próprio aparelho.
import { openBank, RATE } from './bank.js';
import { deleteFont, getFont, saveFont } from './store.js';

const BUNDLED = 'sf/TimGM6mb.sf2';
const CACHE = 'som'; // separado das versões do app, para não baixar de novo a cada atualização

let loading = null; // Promise do banco aberto
let custom = null; // nome do arquivo do aparelho, se for ele o usado
const notes = new Map(); // notas já geradas

async function bundledBytes() {
  const url = new URL(`../${BUNDLED}`, import.meta.url).href;
  const cache = await globalThis.caches?.open(CACHE).catch(() => null);
  let res = await cache?.match(url);
  if (!res) {
    res = await fetch(url);
    if (!res.ok) throw new Error('não baixou');
    await cache?.put(url, res.clone()).catch(() => {});
  }
  return res.arrayBuffer();
}

async function load() {
  const own = await getFont().catch(() => null);
  if (own) {
    try {
      const bank = await openBank(own.bytes.slice(0));
      custom = own.name;
      return bank;
    } catch { /* arquivo estragado: volta à do app */ }
  }
  custom = null;
  return openBank(await bundledBytes());
}

/** Abre uma vez só; se falhar (sem internet na primeira vez), tenta de novo no próximo pedido. */
export function loadBank() {
  loading ??= load().catch((e) => { loading = null; throw e; });
  return loading;
}
export const customName = () => custom;

/** Passa a usar um arquivo do aparelho. Só troca se ele abrir. */
export async function useFile(file) {
  const bytes = await file.arrayBuffer();
  const bank = await openBank(bytes.slice(0));
  await saveFont({ name: file.name, bytes });
  notes.clear();
  custom = file.name;
  loading = Promise.resolve(bank);
}

export async function useBundled() {
  await deleteFont();
  notes.clear();
  loading = null;
  return loadBank();
}

/** A nota como AudioBuffer, com pelo menos `seconds`. Serve em qualquer AudioContext. */
export function noteBuffer(bank, ctx, id, midi, seconds) {
  const key = `${id}|${midi}`;
  let buffer = notes.get(key);
  if (!buffer || buffer.duration < seconds) {
    const data = bank.render(id, midi, Math.ceil(seconds * 2) / 2);
    buffer = ctx.createBuffer(1, data.length, RATE);
    buffer.getChannelData(0).set(data);
    notes.set(key, buffer);
  }
  return buffer;
}
