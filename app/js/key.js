// Tom da música: o regente sobe ou desce todas as vozes para caber no grupo. Código puro.
// A música guarda `shift`: quantos meios tons está acima (ou abaixo) da partitura.
export const KEYS = Array.from({ length: 25 }, (_, i) => 12 - i); // uma oitava para cada lado, de meio em meio tom
export const LOWEST = 40; // nota mais grave que o app consegue ouvir (Mi grave)
export const HIGHEST = 84; // e a mais aguda (o detector vai até 1100 Hz)

export function withKey(song, shift) {
  const add = shift - (song.shift ?? 0);
  return { ...song, shift, voices: song.voices.map((v) => ({ ...v, notes: v.notes.map((n) => ({ ...n, midi: n.midi + add })) })) };
}
/** Outro tom é outra música para as gravações: muda o id. No tom original, volta o id de antes. */
export const keyId = (id, shift) => `${id.replace(/-t-?\d+$/, '')}${shift ? `-t${shift}` : ''}`;
/** O que sobra do id sem a pausa e o tom: serve para achar a versão nova de uma música que mudou. */
export const baseId = (id) => id.replace(/(-p\d+|-t-?\d+)+$/, '');
export const tooLow = (song) => song.voices.some((v) => v.notes.some((n) => n.midi < LOWEST));
export const tooHigh = (song) => song.voices.some((v) => v.notes.some((n) => n.midi > HIGHEST));
export function keyName(shift) {
  if (!shift) return 'Original';
  const n = Math.abs(shift);
  const tones = `${Math.floor(n / 2) || ''}${n % 2 ? '½' : ''}`;
  return `${tones} ${n > 3 ? 'tons' : 'tom'} ${shift > 0 ? 'acima' : 'abaixo'}`;
}
