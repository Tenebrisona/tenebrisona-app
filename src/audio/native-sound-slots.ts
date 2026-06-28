import { MAX_NATIVE_VOLUME, NATIVE_SOUND_IDS, NATIVE_SOUND_RULES } from '../shared/native-sounds'
import type { NativeSoundId, NativeSoundRules } from '../shared/native-sounds'
import type { AudioBus } from '../shared/types/audio.types'

export const NATIVE_SOUND_MODULES = ['mythos', 'sanity', 'madness', 'push'] as const
export type NativeSoundModule = (typeof NATIVE_SOUND_MODULES)[number]

export const NATIVE_SOUND_MODULE_LABELS: Record<NativeSoundModule, string> = {
  mythos: 'Mythos Meter',
  sanity: 'Sanidade',
  madness: 'Surtos',
  push: 'Forçar a Rolagem'
}

export interface NativeSoundSlot extends NativeSoundRules {
  id: NativeSoundId
  module: NativeSoundModule
  name: string
  /** Where the sound enters the mix, synthetic or not. */
  bus: Exclude<keyof AudioBus, 'masterOutput'>
  /** The end of the volume control. More than this is not played, whatever is saved. */
  maxVolume: number
  /**
   * The loudest sample of the synthesizer, in the slots where it is very quiet. A file
   * is brought down to it, so that it never passes `peak * maxVolume`. Null where any level is safe.
   */
  peak: number | null
}

/** Ringing ears have a safe limit of 0.12, and the hum of the vacuum is hardly heard. */
const LEVELS: Partial<Record<NativeSoundId, Pick<NativeSoundSlot, 'peak' | 'maxVolume'>>> = {
  'mythos.vacuum_hum': { peak: 0.025, maxVolume: 2 },
  'madness.sensory_tinnitus': { peak: 0.1, maxVolume: 1.2 },
  // At 1% by default: with the usual 200%, the control would only have its first step
  'madness.scar_whisper': { peak: null, maxVolume: 0.2 }
}

const PLACES: Record<NativeSoundId, Pick<NativeSoundSlot, 'name' | 'bus'>> = {
  'mythos.level1_bed': { name: 'Fundo da Investigação (nível I)', bus: 'sfxBus' },
  'mythos.level2_drone': { name: 'Drone do Presságio (nível II)', bus: 'sfxBus' },
  'mythos.level3_heartbeat': { name: 'Coração do Encontro (nível III)', bus: 'sfxBus' },
  'mythos.level3_industrial': { name: 'Batidas industriais (nível III)', bus: 'sfxBus' },
  // The vacuum closes every other bus
  'mythos.vacuum_hum': { name: 'Zumbido do Vácuo', bus: 'voiceBus' },
  'sanity.whispers_mid': { name: 'Sussurros do som quebrado', bus: 'madnessBus' },
  'sanity.whispers_panic': { name: 'Sussurros do abismo', bus: 'madnessBus' },
  // An effect on the music itself, not a sound beside it
  'sanity.vinyl_glitch': { name: 'Salto do disco riscado', bus: 'ambientBus' },
  'madness.paranoia_steps': { name: 'Passos da paranoia', bus: 'madnessBus' },
  'madness.sensory_tinnitus': { name: 'Zumbido da deficiência psicossomática', bus: 'madnessBus' },
  'madness.violence_heartbeat': { name: 'Coração da violência', bus: 'madnessBus' },
  'madness.amnesia_void': { name: 'Vazio da amnésia', bus: 'madnessBus' },
  'madness.phobia_sting': { name: 'Susto da fobia', bus: 'madnessBus' },
  'madness.hysteria_voices': { name: 'Vozes da histeria', bus: 'madnessBus' },
  'madness.scar_whisper': { name: 'Cicatriz sonora', bus: 'madnessBus' },
  'push.tension_loop': { name: 'Tensão da rolagem', bus: 'madnessBus' },
  'push.success_chord': { name: 'Acorde do sucesso', bus: 'madnessBus' },
  'push.fail_impact': { name: 'Impacto da falha', bus: 'madnessBus' }
}

/** In the order of the screens. */
export const NATIVE_SOUND_SLOTS: readonly NativeSoundSlot[] = NATIVE_SOUND_IDS.map((id) => ({
  id,
  module: id.slice(0, id.indexOf('.')) as NativeSoundModule,
  ...PLACES[id],
  ...NATIVE_SOUND_RULES[id],
  ...(LEVELS[id] ?? { peak: null, maxVolume: MAX_NATIVE_VOLUME })
}))

const BY_ID = new Map(NATIVE_SOUND_SLOTS.map((slot) => [slot.id, slot]))
export const slotOf = (id: NativeSoundId): NativeSoundSlot => BY_ID.get(id)!
