// Timbre das notas e volume geral, escolhidos por cada pessoa no seu aparelho. Código puro.
// São imitações feitas pelo próprio app (harmônicos, ataque e queda), não gravações de instrumentos.
export const TIMBRES = [
  { id: 'suave', name: 'Suave', harmonics: [1, .55, .35, .18, .1, .05], attack: .03 },
  { id: 'brilhante', name: 'Brilhante (aparece mais no alto-falante)', harmonics: [1, .9, .8, .65, .5, .4, .3, .2, .15], attack: .03 },
  { id: 'orgao', name: 'Órgão', harmonics: [1, .8, 0, .6, 0, 0, 0, .4], attack: .02 },
  { id: 'piano', name: 'Piano', harmonics: [1, .6, .35, .25, .12, .08, .05], attack: .008, sustain: .3 },
  { id: 'flauta', name: 'Flauta', harmonics: [1, .18, .06], attack: .06 },
  { id: 'cordas', name: 'Cordas', harmonics: [1, .5, .33, .25, .2, .17, .14, .12, .11, .1], attack: .12 },
];
export const timbreOf = (id) => TIMBRES.find((t) => t.id === id) ?? TIMBRES[0];
/** O controle vai de 0 a 1; o ganho cresce ao quadrado, para o ouvido sentir passos parecidos. No topo, 4 vezes o som original. */
export const gainOf = (volume) => 4 * volume * volume;
