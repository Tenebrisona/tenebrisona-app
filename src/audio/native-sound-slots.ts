import { t } from '../shared/i18n'
import { MAX_NATIVE_VOLUME, NATIVE_SOUND_IDS, NATIVE_SOUND_RULES } from '../shared/native-sounds'
import type { NativeSoundId, NativeSoundRules } from '../shared/native-sounds'
import type { AudioBus } from '../shared/types/audio.types'

export const NATIVE_SOUND_MODULES = ['mythos', 'sanity', 'madness', 'psych', 'push', 'chase'] as const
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
  /**
   * How loud a file may be, as the RMS of its loudest 0.4 s, before the volume of the slot.
   * It is only brought down: a quiet file stays as it is. Null where any loudness is right.
   */
  rms: number | null
}

/**
 * Ringing ears have a safe limit of 0.12, and the hum of the vacuum is hardly heard.
 *
 * The levels of the Mythos go up by steps, and the two layers of level 3 fit
 * together under the limiter, at 0.7, even when their peaks meet. The endings of
 * a pushed roll reach, at their default volume, the loudness of the tension at its top.
 */
const LEVELS: Partial<Record<NativeSoundId, Partial<Pick<NativeSoundSlot, 'peak' | 'rms' | 'maxVolume'>>>> = {
  'mythos.level1_bed': { peak: 0.13, rms: 0.045 },
  'mythos.level2_drone': { peak: 0.2, rms: 0.1 },
  'mythos.level3_ambience': { peak: 0.2, rms: 0.07 },
  'mythos.level3_heartbeat': { peak: 0.38, rms: 0.13 },
  'push.tension_loop': { peak: 0.56, rms: 0.17 },
  'push.success_chord': { peak: 0.85, rms: 0.26 },
  'push.fail_impact': { peak: 0.85, rms: 0.26 },
  // The two loops of a chase play together, over the music
  'chase.pulse_loop': { peak: 0.5, rms: 0.15 },
  'chase.pursuer_loop': { peak: 0.4, rms: 0.12 },
  'chase.obstacle_crash': { peak: 0.8, rms: 0.24 },
  'chase.maneuver_surge': { peak: 0.55, rms: 0.17 },
  'chase.escape_relief': { peak: 0.6, rms: 0.18 },
  'chase.caught_impact': { peak: 0.85, rms: 0.28 },
  'mythos.vacuum_hum': { peak: 0.025 },
  'madness.sensory_tinnitus': { peak: 0.1, maxVolume: 1.2 },
  // At 1% by default: with the usual 200%, the control would only have its first step
  'madness.scar_whisper': { maxVolume: 0.2 }
}

const BUSES: Record<NativeSoundId, NativeSoundSlot['bus']> = {
  'mythos.level1_bed': 'sfxBus',
  'mythos.level2_drone': 'sfxBus',
  'mythos.level3_ambience': 'sfxBus',
  'mythos.level3_heartbeat': 'sfxBus',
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
  'push.fail_impact': 'madnessBus',
  // Out of the ambientBus and the sfxBus, which a stumble and a pushed roll lower
  'chase.pulse_loop': 'madnessBus',
  'chase.pursuer_loop': 'madnessBus',
  'chase.obstacle_crash': 'madnessBus',
  'chase.maneuver_surge': 'madnessBus',
  'chase.escape_relief': 'madnessBus',
  'chase.caught_impact': 'madnessBus'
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
  peak: null,
  rms: null,
  maxVolume: MAX_NATIVE_VOLUME,
  ...LEVELS[id]
}))

const BY_ID = new Map(NATIVE_SOUND_SLOTS.map((slot) => [slot.id, slot]))
export const slotOf = (id: NativeSoundId): NativeSoundSlot => BY_ID.get(id)!
