import { NO_MOTION, SPATIAL_RANGES } from './spatial.js'
import type { SpatialMotion } from './spatial.js'

/** What the app does to a sound while it plays. The file itself never changes. */

export const FILTER_TYPES = ['off', 'lowpass', 'bandpass', 'highpass'] as const
export type AssetFilterType = (typeof FILTER_TYPES)[number]

/** What firing an effect does while it still sounds: another copy, from the start again, or silence. */
export const RETRIGGER_MODES = ['overlap', 'restart', 'toggle'] as const
export type RetriggerMode = (typeof RETRIGGER_MODES)[number]

export interface AssetSound extends SpatialMotion {
  fade_in_ms: number
  fade_out_ms: number
  /** Changes the speed too, as a tape would. */
  pitch_semitones: number
  filter_type: AssetFilterType
  /** Cut of `lowpass` and `highpass`, and center of `bandpass`. */
  filter_hz: number
  /** From -1 (left) to 1 (right). A sound that moves around comes from that side. */
  pan: number
  /** How far it is inside a room of stone, from 0 to 1. */
  room_mix: number
  /** From 0 to 1: the valve, the uneven turntable and the noise of a machine of the 1920s. The noise is only there with the sound. */
  vintage: number
  /** The four below are only for effects. Each shot is up to this far from the original, either way. */
  pitch_jitter_cents: number
  volume_jitter_db: number
  /** From 0 to 1, over `pan`. */
  pan_jitter: number
  retrigger_mode: RetriggerMode
  /** Whether the music goes down while it plays. */
  duck_ambient: 0 | 1
}

export const DEFAULT_ASSET_SOUND: Readonly<AssetSound> = {
  fade_in_ms: 0, fade_out_ms: 0, pitch_semitones: 0, filter_type: 'off', filter_hz: 1000, pan: 0, room_mix: 0, vintage: 0,
  pitch_jitter_cents: 0, volume_jitter_db: 0, pan_jitter: 0, retrigger_mode: 'overlap', duck_ambient: 1,
  ...NO_MOTION
}

/** The numbers, with the least and the most that each one can be. */
export const ASSET_SOUND_RANGES = {
  fade_in_ms: { min: 0, max: 30_000 },
  fade_out_ms: { min: 0, max: 30_000 },
  pitch_semitones: { min: -12, max: 12 },
  filter_hz: { min: 80, max: 16_000 },
  pan: { min: -1, max: 1 },
  room_mix: { min: 0, max: 1 },
  vintage: { min: 0, max: 1 },
  pitch_jitter_cents: { min: 0, max: 300 },
  volume_jitter_db: { min: 0, max: 12 },
  pan_jitter: { min: 0, max: 1 },
  ...SPATIAL_RANGES
} as const satisfies Partial<Record<keyof AssetSound, { min: number; max: number }>>

/** What only matters while something else is on. */
const DEPENDS_ON: Partial<Record<keyof AssetSound, 'filter_type' | 'spatial_path'>> = {
  filter_hz: 'filter_type', spatial_depth: 'spatial_path', spatial_speed: 'spatial_path'
}

/** The app plays it as the file is. */
export const isPlainSound = (sound: AssetSound): boolean => (Object.keys(DEFAULT_ASSET_SOUND) as (keyof AssetSound)[]).every((key) => {
  const owner = DEPENDS_ON[key]
  return sound[key] === DEFAULT_ASSET_SOUND[key] || (owner !== undefined && sound[owner] === 'off')
})
