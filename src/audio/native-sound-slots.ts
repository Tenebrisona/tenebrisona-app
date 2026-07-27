import { t } from '../shared/i18n'
import { MAX_NATIVE_VOLUME, NATIVE_SOUND_IDS, NATIVE_SOUND_RULES } from '../shared/native-sounds'
import type { NativeSoundId, NativeSoundRules } from '../shared/native-sounds'
import type { AudioBus } from '../shared/types/audio.types'

export const NATIVE_SOUND_MODULES = ['mythos', 'sanity', 'madness', 'psych', 'push'] as const
export type NativeSoundModule = (typeof NATIVE_SOUND_MODULES)[number]

export interface NativeSoundSlot extends NativeSoundRules {
  id: NativeSoundId
  module: NativeSoundModule
  /** In the current language. */
  readonly name: string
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

const BUSES: Record<NativeSoundId, NativeSoundSlot['bus']> = {
  'mythos.level1_bed': 'sfxBus',
  'mythos.level2_drone': 'sfxBus',
  'mythos.level3_heartbeat': 'sfxBus',
  'mythos.level3_industrial': 'sfxBus',
  // The vacuum closes every other bus
  'mythos.vacuum_hum': 'voiceBus',
  'sanity.whispers_mid': 'madnessBus',
  'sanity.whispers_panic': 'madnessBus',
  // An effect on the music itself, not a sound beside it
  'sanity.vinyl_glitch': 'ambientBus',
  'madness.paranoia_steps': 'madnessBus',
  'madness.sensory_tinnitus': 'madnessBus',
  'madness.violence_heartbeat': 'madnessBus',
  'madness.amnesia_void': 'madnessBus',
  'madness.phobia_sting': 'madnessBus',
  'madness.hysteria_voices': 'madnessBus',
  'madness.scar_whisper': 'madnessBus',
  'madness.significant_sobs': 'madnessBus',
  'madness.faint_collapse': 'madnessBus',
  'madness.flee_breath': 'madnessBus',
  'madness.mania_pulse': 'madnessBus',
  'psych.loss_minor': 'madnessBus',
  'psych.loss_major': 'madnessBus',
  'psych.loss_tension': 'madnessBus',
  'push.tension_loop': 'madnessBus',
  'push.success_chord': 'madnessBus',
  'push.fail_impact': 'madnessBus'
}

/** In the order of the screens. */
export const NATIVE_SOUND_SLOTS: readonly NativeSoundSlot[] = NATIVE_SOUND_IDS.map((id) => ({
  id,
  module: id.slice(0, id.indexOf('.')) as NativeSoundModule,
  // A getter, so that it follows the language
  get name() {
    return t(`nativeSounds.slot.${id}`)
  },
  bus: BUSES[id],
  ...NATIVE_SOUND_RULES[id],
  ...(LEVELS[id] ?? { peak: null, maxVolume: MAX_NATIVE_VOLUME })
}))

const BY_ID = new Map(NATIVE_SOUND_SLOTS.map((slot) => [slot.id, slot]))
export const slotOf = (id: NativeSoundId): NativeSoundSlot => BY_ID.get(id)!
