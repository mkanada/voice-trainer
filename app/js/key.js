// Tom da música: o regente sobe ou desce todas as vozes para caber no grupo. Código puro.
// A música guarda `shift`: quantos meios tons está acima (ou abaixo) da partitura.
export const KEYS = [6, 5, 4, 3, 2, 1, 0, -1, -2, -3, -4, -5, -6];
export const LOWEST = 40; // nota mais grave que o app consegue ouvir (Mi grave)

export function withKey(song, shift) {
  const add = shift - (song.shift ?? 0);
  return { ...song, shift, voices: song.voices.map((v) => ({ ...v, notes: v.notes.map((n) => ({ ...n, midi: n.midi + add })) })) };
}
/** Outro tom é outra música para as gravações: muda o id. No tom original, volta o id de antes. */
export const keyId = (id, shift) => `${id.replace(/-t-?\d+$/, '')}${shift ? `-t${shift}` : ''}`;
/** O que sobra do id sem a pausa e o tom: serve para achar a versão nova de uma música que mudou. */
export const baseId = (id) => id.replace(/(-p\d+|-t-?\d+)+$/, '');
export const tooLow = (song) => song.voices.some((v) => v.notes.some((n) => n.midi < LOWEST));
export function keyName(shift) {
  if (!shift) return 'Original';
  const n = Math.abs(shift);
  const tones = `${Math.floor(n / 2) || ''}${n % 2 ? '½' : ''}`;
  return `${tones} ${n > 3 ? 'tons' : 'tom'} ${shift > 0 ? 'acima' : 'abaixo'}`;
}
