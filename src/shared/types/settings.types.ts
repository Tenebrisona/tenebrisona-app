export const MOTION_PREFERENCES = ['auto', 'full', 'reduced'] as const
export type MotionPreference = (typeof MOTION_PREFERENCES)[number]

export interface AppSettings {
  /** `auto` follows the operating system. */
  motion: MotionPreference
}

export const DEFAULT_SETTINGS: AppSettings = { motion: 'auto' }
