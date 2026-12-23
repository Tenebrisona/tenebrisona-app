import type { FileProblem } from '../../audio/NativeSounds'
import { NATIVE_SOUND_RULES } from '../../shared/native-sounds'
import type { NativeSoundConfig, NativeSoundId, NativeSoundParam } from '../../shared/native-sounds'

/** What the sound is and when it is heard, for who does not know the module by heart. */
export const DESCRIPTIONS: Record<NativeSoundId, string> = {
  'mythos.level1_bed': 'Vento distante, só no nível I. Vem desligado: o nível I é silencioso.',
  'mythos.level2_drone': 'Nota grave e contínua, nos níveis II e III.',
  'mythos.level3_heartbeat': 'Batimento opressivo, no nível III.',
  'mythos.level3_industrial': 'Pancadas de metal, no nível III.',
  'mythos.vacuum_hum': 'O pouco que resta quando o Vácuo cala tudo. Um arquivo aqui toca bem baixo.',
  'sanity.whispers_mid': 'Sussurros espaçados, com a Sanidade do grupo na faixa do som quebrado.',
  'sanity.whispers_panic': 'Sussurros agudos e colados ao ouvido, com o grupo no abismo.',
  'sanity.vinyl_glitch': 'A música salta e repete um trecho. Com um arquivo, ela para a cada salto, o arquivo toca uma vez e ela volta.',
  'madness.paranoia_steps': 'Passos em volta da mesa, no surto de paranoia.',
  'madness.sensory_tinnitus': 'Zumbido agudo no ouvido. O volume tem um teto de segurança, também para arquivos.',
  'madness.violence_heartbeat': 'Coração distorcido, no surto de violência.',
  'madness.amnesia_void': 'Zumbido e sussurros soltos, no surto de amnésia.',
  'madness.phobia_sting': 'Coração, respiração e sussurros, no surto de fobia. Um arquivo toca uma vez.',
  'madness.hysteria_voices': 'Vidro, choro e vozes, no surto de histeria.',
  'madness.scar_whisper': 'Sussurros quase inaudíveis, enquanto alguém tem insanidade indefinida.',
  'push.tension_loop': 'Coração que acelera até os dados pararem.',
  'push.success_chord': 'Alívio, quando a rolagem forçada dá certo.',
  'push.fail_impact': 'Golpe e sino, depois do silêncio, quando a rolagem forçada falha.'
}

const PROBLEMS: Record<FileProblem, string> = {
  missing: 'O arquivo não foi encontrado. Localize-o na aba Biblioteca.',
  too_long: 'O arquivo é longo demais.',
  unreadable: 'O arquivo não pôde ser aberto. Escolha outro ou toque em Ouvir para tentar de novo.'
}

/** What is wrong with the file of a slot, and what plays meanwhile. */
export function problemText(id: NativeSoundId, problem: FileProblem): string {
  const limit = problem !== 'too_long' ? ''
    : NATIVE_SOUND_RULES[id].isLoop ? ' O limite é de 10 minutos.' : ' Um som que toca uma vez pode ter cerca de 2 minutos: corte-o na aba Biblioteca.'
  return `${PROBLEMS[problem]}${limit} Enquanto isso, toca o som do app.`
}

const UNITS: Record<NativeSoundParam['unit'], string> = { s: ' s', bpm: ' BPM', Hz: ' Hz', st: ' semitons', '': '' }

export function paramText({ unit, step }: NativeSoundParam, value: number): string {
  const digits = step >= 1 ? 0 : step >= 0.1 ? 1 : 2
  const number = value.toLocaleString('pt-BR', { minimumFractionDigits: digits, maximumFractionDigits: digits })
  return unit === 'st' && Math.abs(value) === 1 ? `${number} semitom` : `${number}${UNITS[unit]}`
}

export function isDefault({ slot_id, mode, custom_asset_id, volume, enabled, dsp_params }: NativeSoundConfig): boolean {
  const rules = NATIVE_SOUND_RULES[slot_id]
  return mode === 'synthetic' && custom_asset_id === null && volume === rules.volume && enabled === rules.enabled &&
    rules.params.every((param) => dsp_params[param.id] === param.default)
}
