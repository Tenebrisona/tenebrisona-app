export const MOTION_PREFERENCES = ['auto', 'full', 'reduced'] as const
export type MotionPreference = (typeof MOTION_PREFERENCES)[number]

/** Microphones differ a lot, and some give very little. */
export const MAX_VOICE_VOLUME = 4

export interface AppSettings {
  /** `auto` follows the operating system. */
  motion: MotionPreference
  /** From 0 to 1. */
  masterVolume: number
  /** Volume of the transformed voice, from 0 to MAX_VOICE_VOLUME. 1 is the level of the music. */
  voiceVolume: number
}

export const DEFAULT_SETTINGS: AppSettings = { motion: 'auto', masterVolume: 1, voiceVolume: 1 }
