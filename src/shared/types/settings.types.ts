import type { GroupSanityMode } from './sanity.types.js'
import type { Locale } from '../i18n/locales.js'

export const MOTION_PREFERENCES = ['auto', 'full', 'reduced'] as const
export type MotionPreference = (typeof MOTION_PREFERENCES)[number]

/** `on` binds the single keys, `alt` asks for Alt with each one, and `off` leaves only the mouse. */
export const SHORTCUT_MODES = ['on', 'alt', 'off'] as const
export type ShortcutMode = (typeof SHORTCUT_MODES)[number]

/** Microphones differ a lot, and some give very little. */
export const MAX_VOICE_VOLUME = 4

export const DUCKING_THRESHOLD_DB = { min: -60, max: -20 } as const
export const DUCKING_REDUCTION_DB = { min: 0, max: 24 } as const

export interface AppSettings {
  /** `auto` follows the operating system. */
  motion: MotionPreference
  /** From 0 to 1. */
  masterVolume: number
  /** Volume of the transformed voice, from 0 to MAX_VOICE_VOLUME. 1 is the level of the music. */
  voiceVolume: number
  singleKeyShortcuts: ShortcutMode
  /** Lowers the music while the Keeper speaks into the microphone. */
  voiceDuckingEnabled: boolean
  /** Level of the microphone that counts as speech. */
  voiceDuckingThresholdDb: number
  /** How much the music goes down. */
  voiceDuckingReductionDb: number
  /** Copies each imported file to the folder of the app, so that moving the original breaks nothing. */
  copyImportsToLibrary: boolean
  /** What the sound of the session follows. */
  groupSanityMode: GroupSanityMode
  locale: Locale
  menuMusicEnabled: boolean
  /** From 0 to 1, before the general volume. */
  menuMusicVolume: number
  /** The clicks of the menu. Never heard in Ao Vivo. */
  uiSoundsEnabled: boolean
  /** The film grain and the vignette of the menu. */
  analogGrainEnabled: boolean
  /** The one that "Continuar" opens. It may have been deleted or archived since. */
  lastInvestigationId: number | null
}

export const DEFAULT_SETTINGS: AppSettings = {
  motion: 'auto',
  masterVolume: 1,
  voiceVolume: 1,
  singleKeyShortcuts: 'on',
  voiceDuckingEnabled: true,
  voiceDuckingThresholdDb: -45,
  voiceDuckingReductionDb: 9,
  copyImportsToLibrary: false,
  groupSanityMode: 'average',
  locale: 'pt-BR',
  menuMusicEnabled: true,
  menuMusicVolume: 0.6,
  uiSoundsEnabled: true,
  analogGrainEnabled: true,
  lastInvestigationId: null
}
