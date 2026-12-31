import type { GroupSanityMode } from './sanity.types.js'
import type { Locale } from '../i18n/locales.js'
import { VTT_DEFAULT_PORT } from './vtt.types.js'
import type { WhisperRouting } from './whisper.types.js'

export const DEVICE_ID_MAX_LENGTH = 500

export const MOTION_PREFERENCES = ['auto', 'full', 'reduced'] as const
export type MotionPreference = (typeof MOTION_PREFERENCES)[number]

/** `on` binds the single keys, `alt` asks for Alt with each one, and `off` leaves only the mouse. */
export const SHORTCUT_MODES = ['on', 'alt', 'off'] as const
export type ShortcutMode = (typeof SHORTCUT_MODES)[number]

/** The keys that answer in any program, only with these modifiers. */
export const GLOBAL_SHORTCUT_MODES = ['off', 'alt-shift', 'ctrl-alt-shift'] as const
export type GlobalShortcutMode = (typeof GLOBAL_SHORTCUT_MODES)[number]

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
  /** The next three are from 0 to 1, before the general volume: the music, the ambiences and the effects of the session. */
  musicVolume: number
  ambienceVolume: number
  sfxVolume: number
  singleKeyShortcuts: ShortcutMode
  globalShortcuts: GlobalShortcutMode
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
  /** Asks GitHub for the latest version, once, when the app opens. */
  checkUpdatesOnOpen: boolean
  /** The one that "Continuar" opens. It may have been deleted or archived since. */
  lastInvestigationId: number | null
  /** Where the table hears: speakers, or the virtual cable of a call. Empty for the default of the system. */
  tableSinkId: string
  /** The headphones of the Keeper. Null, or the same as the table, for no monitor. */
  monitorSinkId: string | null
  /** From 0 to 1. */
  monitorVolume: number
  /** The Keeper also hears the live microphone in the monitor. */
  monitorLiveVoice: boolean
  /** Empty for the default of the system. */
  micDeviceId: string
  /** The next four change with `configureVtt`, which also opens and closes the socket. */
  vttBridgeEnabled: boolean
  vttBridgePort: number
  /** A combat in the tabletop raises the Mythos Meter. */
  vttAutoCombatMythos: boolean
  /** The chase tracker of the tabletop moves the chase. */
  vttAutoChase: boolean
  /** From 0 to 1: how loud the bot is in the call. The general volume is only for the table. */
  discordStreamVolume: number
  /** The bot also sends the live microphone, and not only the recorded voices. */
  discordIncludeLiveVoice: boolean
  /** While the bot transmits, nothing comes out of the device of the table. */
  discordMuteLocalTable: boolean
  /** When the app opens, the bot goes back to the last channel. */
  discordAutoConnect: boolean
  /** The last channel where the bot was heard. Empty before the first one. */
  discordLastGuildId: string
  discordLastChannelId: string
  /** 0 for any free port. */
  whisperLanPort: number
  /** Of an investigator who was not given another one. It only matters with a phone connected. */
  whisperDefaultRouting: WhisperRouting
  /** The players change the Sanity of their own investigators in their phones. */
  whisperPlayersEdit: boolean
}

export const DEFAULT_SETTINGS: AppSettings = {
  motion: 'auto',
  masterVolume: 1,
  voiceVolume: 1,
  musicVolume: 1,
  ambienceVolume: 1,
  sfxVolume: 1,
  singleKeyShortcuts: 'on',
  globalShortcuts: 'off',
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
  checkUpdatesOnOpen: true,
  lastInvestigationId: null,
  tableSinkId: '',
  monitorSinkId: null,
  monitorVolume: 1,
  monitorLiveVoice: false,
  micDeviceId: '',
  vttBridgeEnabled: false,
  vttBridgePort: VTT_DEFAULT_PORT,
  vttAutoCombatMythos: false,
  vttAutoChase: true,
  discordStreamVolume: 1,
  discordIncludeLiveVoice: false,
  discordMuteLocalTable: false,
  discordAutoConnect: false,
  discordLastGuildId: '',
  discordLastChannelId: '',
  whisperLanPort: 0,
  whisperDefaultRouting: 'private',
  whisperPlayersEdit: true
}
