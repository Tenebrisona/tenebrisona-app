import { BOUT_KINDS } from './types/sanity.types.js'
import type { BoutKind } from './types/sanity.types.js'
import type { NativeSoundId } from './native-sounds.js'
import { NO_MOTION, SPATIAL_PATHS } from './spatial.js'
import type { SpatialMotion } from './spatial.js'

/** The sound of the app for each result of the table. It plays when the pool of the bout is empty. */
export const BOUT_SLOTS = {
  amnesia: 'madness.amnesia_void',
  psychosomatic_disability: 'madness.sensory_tinnitus',
  violence: 'madness.violence_heartbeat',
  paranoia: 'madness.paranoia_steps',
  significant_person: 'madness.significant_sobs',
  faint: 'madness.faint_collapse',
  flee: 'madness.flee_breath',
  hysteria: 'madness.hysteria_voices',
  phobia: 'madness.phobia_sting',
  mania: 'madness.mania_pulse'
} as const satisfies Record<BoutKind, NativeSoundId>

export const SHOCK_KINDS = ['loss_minor', 'loss_major'] as const
export type ShockKind = (typeof SHOCK_KINDS)[number]

export const SHOCK_SLOTS = {
  loss_minor: 'psych.loss_minor',
  loss_major: 'psych.loss_major'
} as const satisfies Record<ShockKind, NativeSoundId>

/** Each one has a list of files, drawn without repeating the last. Empty, it uses the sounds of the app. */
export const STINGER_POOL_IDS = [...BOUT_KINDS, ...SHOCK_KINDS] as const
export type StingerPoolId = (typeof STINGER_POOL_IDS)[number]
export const POOL_SLOTS = { ...BOUT_SLOTS, ...SHOCK_SLOTS } as const satisfies Record<StingerPoolId, NativeSoundId>

/** One file of a pool. */
export interface Stinger {
  id: number
  pool_id: StingerPoolId
  asset_id: number
  enabled: boolean
  /** Linear gain, from 0 to MAX_NATIVE_VOLUME, over the volume of the file in the library. */
  volume: number
}
export type StingerUpdate = Partial<Pick<Stinger, 'enabled' | 'volume'>>

/** Longer files are faded out here, at the table and in a phone. */
export const MAX_STING_SECONDS = 30
export const MAX_STINGERS_PER_POOL = 50

/** `auto` is the way of the bout itself. */
export const BOUT_SPATIAL_PATHS = ['auto', ...SPATIAL_PATHS] as const
export type BoutSpatialPath = (typeof BOUT_SPATIAL_PATHS)[number]

const way = (spatial_path: SpatialMotion['spatial_path'], spatial_depth = NO_MOTION.spatial_depth, spatial_speed = NO_MOTION.spatial_speed): SpatialMotion =>
  ({ spatial_path, spatial_depth, spatial_speed })

/** What each bout does with where its stings are. The ones that happen inside the head stay there. */
const BOUT_MOTIONS: Record<BoutKind, SpatialMotion> = {
  amnesia: way('retreat', 0.5, 0.7),
  psychosomatic_disability: way('off'),
  violence: way('stalk_nape', 0.8, 1.2),
  paranoia: way('pass_behind'),
  significant_person: way('stalk_nape', 0.4, 0.7),
  faint: way('off'),
  flee: way('retreat'),
  hysteria: way('orbit'),
  phobia: way('stalk_nape'),
  mania: way('orbit', 0.6, 1.8)
}

/** For a sting that has no way of its own. */
export const boutMotion = (kind: BoutKind, path: BoutSpatialPath): SpatialMotion => (path === 'auto' ? BOUT_MOTIONS[kind] : way(path))
export const boutSpatialPath = (kind: BoutKind, path: BoutSpatialPath): SpatialMotion['spatial_path'] => boutMotion(kind, path).spatial_path

/** What a bout does to the soundtrack for as long as it lasts, and how often it strikes. */
export interface BoutEffect {
  kind: BoutKind
  /** Volume of the music and of the effects, from 0 to 1. */
  level: number
  /** Low-pass over them. */
  cutoff_hz: number
  /** On the music, from 0 to 1. */
  distortion: number
  /** The wait between two stings is drawn between these two, in seconds. */
  min_interval_s: number
  max_interval_s: number
  /** How its stings move around who listens. A file with a way of its own keeps it. */
  spatial_path: BoutSpatialPath
}
/** The two ends of the interval always travel together. */
export type BoutEffectUpdate = Partial<Pick<BoutEffect, 'level' | 'cutoff_hz' | 'distortion' | 'spatial_path'>> &
  (Pick<BoutEffect, 'min_interval_s' | 'max_interval_s'> | { min_interval_s?: undefined; max_interval_s?: undefined })

export const BOUT_EFFECT_RANGES = {
  level: { min: 0, max: 1 },
  cutoff_hz: { min: 100, max: 20_000 },
  distortion: { min: 0, max: 1 },
  min_interval_s: { min: 5, max: 120 },
  max_interval_s: { min: 5, max: 120 }
} as const

/** A bout may last for many minutes, so none of them silences the table for good. */
const DEFAULT_MIX: Record<BoutKind, Pick<BoutEffect, 'level' | 'cutoff_hz' | 'distortion'>> = {
  amnesia: { level: 0.15, cutoff_hz: 500, distortion: 0 },
  psychosomatic_disability: { level: 0.5, cutoff_hz: 400, distortion: 0 },
  violence: { level: 0.9, cutoff_hz: 20_000, distortion: 0.8 },
  paranoia: { level: 0.12, cutoff_hz: 2500, distortion: 0 },
  significant_person: { level: 0.35, cutoff_hz: 1200, distortion: 0 },
  faint: { level: 0.2, cutoff_hz: 350, distortion: 0 },
  flee: { level: 0.9, cutoff_hz: 20_000, distortion: 0.6 },
  hysteria: { level: 0.45, cutoff_hz: 6000, distortion: 0 },
  phobia: { level: 0.4, cutoff_hz: 1500, distortion: 0 },
  mania: { level: 0.9, cutoff_hz: 20_000, distortion: 0.4 }
}

export const defaultBoutEffect = (kind: BoutKind): BoutEffect =>
  ({ kind, ...DEFAULT_MIX[kind], min_interval_s: 12, max_interval_s: 30, spatial_path: 'auto' })

export interface PsychologicalConfig {
  /** Every bout, in the order of the table, with the defaults filled in. */
  bouts: BoutEffect[]
  /** Oldest first. */
  stingers: Stinger[]
}
