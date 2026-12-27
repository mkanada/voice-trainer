// Lê uma soundfont (SF2, SF3 ou DLS) e gera o áudio de cada nota, sem tela nem som.
// Gera a nota inteira de uma vez; quem toca, na hora certa, é o js/audio.js.
import { SoundBankLoader, SpessaSynthProcessor } from '../vendor/spessasynth.js';

export const RATE = 44100;

export async function openBank(bytes) {
  const synth = new SpessaSynthProcessor(RATE, { effectsEnabled: false, eventsEnabled: false });
  await synth.processorInitialized;
  synth.soundBankManager.addSoundBank(SoundBankLoader.fromArrayBuffer(bytes), 'main');
  // Kits de bateria ficam de fora: cada tecla é uma pancada diferente, não uma nota.
  const instruments = synth.soundBankManager.presetList
    .filter((p) => !(p.isDrum || p.isGMGSDrum))
    .map((p) => ({ id: `sf:${p.bankMSB}:${p.bankLSB}:${p.program}`, name: p.name.trim(), program: p.program, bankMSB: p.bankMSB, bankLSB: p.bankLSB }))
    .sort((a, b) => a.bankMSB - b.bankMSB || a.bankLSB - b.bankLSB || a.program - b.program);
  if (!instruments.length) throw new Error('sem instrumentos');
  const find = (id) => instruments.find((i) => i.id === id) ?? instruments[0];

  /** A nota segurada por `seconds`, em mono, sem corrigir o volume. */
  function raw(instrument, midi, seconds) {
    synth.stopAllChannels(true);
    synth.controllerChange(0, 0, instrument.bankMSB);
    synth.controllerChange(0, 32, instrument.bankLSB);
    synth.programChange(0, instrument.program);
    synth.noteOn(0, midi, 100);
    const length = Math.ceil(seconds * RATE);
    const left = new Float32Array(length);
    const right = new Float32Array(length);
    for (let i = 0; i < length; i += 128) synth.process(left, right, i, Math.min(128, length - i));
    for (let i = 0; i < length; i++) left[i] = (left[i] + right[i]) / 2;
    return left;
  }

  // Uma correção de volume por instrumento, medida no Dó central, para todos soarem parecidos.
  const gains = new Map();
  function gainFor(instrument) {
    if (!gains.has(instrument.id)) {
      const peak = raw(instrument, 60, 0.6).reduce((m, v) => Math.max(m, Math.abs(v)), 0);
      gains.set(instrument.id, peak > 0.005 ? 1 / peak : 8);
    }
    return gains.get(instrument.id);
  }

  return {
    instruments,
    find,
    render(id, midi, seconds) {
      const instrument = find(id);
      const gain = gainFor(instrument);
      const data = raw(instrument, midi, seconds);
      for (let i = 0; i < data.length; i++) data[i] *= gain;
      return data;
    },
  };
}
