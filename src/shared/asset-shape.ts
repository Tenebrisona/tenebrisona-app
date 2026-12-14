/** What a sound with `AssetSound` becomes in one playback, as numbers. The app and the phones of the players follow the same ones. */
import { trajectorySide } from './spatial.js'
import type { SpatialMotion, TrajectoryOptions } from './spatial.js'
import type { AssetFilterType, AssetSound } from './asset-sound.js'
import type { Asset } from './types/investigation.types.js'

/** The slopes of a filter without a peak at the cut, in the dB that Web Audio asks for. */
const FLAT_Q = -3
/** Two in a row leave about an octave, as an old radio does. */
const RADIO_Q = 0.9
/** Gives back part of what the radio takes from a sound with every frequency. */
const RADIO_GAIN = 2

/** The Q of each filter in a row that a type of filter needs. */
export const filterStages = (type: AssetFilterType): readonly number[] =>
  type === 'off' ? [] : type === 'bandpass' ? [RADIO_Q, RADIO_Q] : [FLAT_Q]

/** What the jitter of one shot drew, from -1 to 1. */
export interface Draw {
  pitch: number
  volume: number
  pan: number
}

export const NO_DRAW: Draw = { pitch: 0, volume: 0, pan: 0 }

/** `random` goes from 0 to 1. */
export function drawShot(random: () => number): Draw {
  return { pitch: random() * 2 - 1, volume: random() * 2 - 1, pan: random() * 2 - 1 }
}

/** How much faster than the file it plays. */
export function speedOf({ pitch_semitones, pitch_jitter_cents }: AssetSound, draw = NO_DRAW): number {
  return 2 ** ((pitch_semitones + (draw.pitch * pitch_jitter_cents) / 100) / 12)
}

/** Never over the top of the volume slider. */
export function volumeOf({ volume, volume_jitter_db }: Pick<Asset, 'volume' | 'volume_jitter_db'>, draw: Draw): number {
  return Math.min(1, volume * 10 ** ((draw.volume * volume_jitter_db) / 20))
}

/** The sound with the side of one shot, and which way it goes around if it moves. */
export function placed<T extends Pick<AssetSound, 'pan' | 'pan_jitter'>>(sound: T, draw: Draw): T & { way: Pick<TrajectoryOptions, 'side' | 'seed'> } {
  const pan = Math.max(-1, Math.min(1, sound.pan + draw.pan * sound.pan_jitter))
  return { ...sound, pan, way: trajectorySide(pan, draw.pan) }
}

/** A sound without a way of its own takes this one. */
export const moved = <T extends SpatialMotion>(sound: T, motion: SpatialMotion | undefined): T =>
  (motion && sound.spatial_path === 'off' ? { ...sound, ...motion } : sound)

/** The fade out of a sound whose voice has an echo after it, in seconds. The echo never ends at once; the one of a room ends by itself. */
export const fadeOutOf = ({ fade_out_ms }: Pick<AssetSound, 'fade_out_ms'>, echo: number): number =>
  Math.max(fade_out_ms / 1000, Math.min(1, echo / 2))

/**
 * A panner adds one side to the other: up to 3 dB more power when they are alike, and none when they
 * are not. Taking half of it leaves any file within 1.5 dB of its level in the center.
 */
const panLevel = (pan: number) => (1 + Math.sin((Math.abs(pan) * Math.PI) / 2)) ** -0.25
/** What the filter and the pan do to the level, to be put back. */
export const levelOf = ({ filter_type, pan, spatial_path }: Pick<AssetSound, 'filter_type' | 'pan' | 'spatial_path'>) =>
  // What moves around has no panner of two speakers
  (filter_type === 'bandpass' ? RADIO_GAIN : 1) * (spatial_path === 'off' ? panLevel(pan) : 1)
