/**
 * What the Keeper writes about a sound: the card of the grimoire. It never changes the file, and only
 * `linked_voice_preset_id` and `intro_end_ms` change how it plays.
 */

export const ERAS = ['1920s', 'gaslight', 'modern', 'pulp', 'dreamlands', 'timeless'] as const
export type Era = (typeof ERAS)[number]

export const INTENSITIES = [1, 2, 3] as const
export type Intensity = (typeof INTENSITIES)[number]

/** The level of the Mythos Meter that a music goes with, or the relief from it. */
export const MYTHOS_AFFINITIES = ['level1', 'level2', 'level3', 'refuge'] as const
export type MythosAffinity = (typeof MYTHOS_AFFINITIES)[number]

export const MOODS = ['calm', 'melancholic', 'mysterious', 'tense', 'ominous', 'frantic', 'triumphant', 'sacred', 'festive'] as const
export type Mood = (typeof MOODS)[number]

export const TIME_SIGNATURES = ['4/4', '3/4', '6/8', '5/4', 'free'] as const
export type TimeSignature = (typeof TIME_SIGNATURES)[number]

export const SPACE_KINDS = ['room', 'mansion', 'library', 'hospital', 'church', 'crypt', 'cave', 'street', 'forest', 'sea', 'vehicle', 'void'] as const
export type SpaceKind = (typeof SPACE_KINDS)[number]

export const WEATHER_TIMES = ['day', 'dusk', 'night', 'rain', 'storm', 'wind', 'snow', 'fog'] as const
export type WeatherTime = (typeof WEATHER_TIMES)[number]

/** A bed holds the place by itself; a texture goes over one. */
export const LAYER_ROLES = ['bed', 'texture'] as const
export type LayerRole = (typeof LAYER_ROLES)[number]

export const SFX_CATEGORIES = ['door', 'footsteps', 'weapon', 'impact', 'object', 'machine', 'vehicle', 'weather', 'animal', 'creature', 'human', 'ritual'] as const
export type SfxCategory = (typeof SFX_CATEGORIES)[number]

export const COLOR_ACCENTS = ['default', 'amber', 'crimson', 'verdigris', 'abyss', 'sepia'] as const
export type ColorAccent = (typeof COLOR_ACCENTS)[number]

export const DELIVERY_STYLES = ['neutral', 'whisper', 'shout', 'crying', 'laughing', 'chant', 'radio', 'inhuman'] as const
export type DeliveryStyle = (typeof DELIVERY_STYLES)[number]

/** Null in any of them means that the Keeper did not say. */
export interface AssetMetadata {
  favorite: 0 | 1
  /** Empty when there are none. */
  keeper_notes: string
  era: Era | null
  intensity: Intensity | null
  artist: string | null
  album: string | null

  // Music
  mythos_affinity: MythosAffinity | null
  mood: Mood | null
  instrumentation: string | null
  time_signature: TimeSignature | null
  /** The first pass plays from the start of the cut, and the others from here. From the start of the file, as the cut. */
  intro_end_ms: number | null

  // Ambience
  space_kind: SpaceKind | null
  weather_time: WeatherTime | null
  layer_role: LayerRole | null

  // Effects
  sfx_category: SfxCategory | null
  color_accent: ColorAccent

  // Recorded voices
  character_name: string | null
  transcript_cue: string | null
  delivery_style: DeliveryStyle | null
  /** A voice of the studio that this one goes through. */
  linked_voice_preset_id: number | null
}

export const DEFAULT_ASSET_METADATA: Readonly<AssetMetadata> = {
  favorite: 0, keeper_notes: '', era: null, intensity: null, artist: null, album: null,
  mythos_affinity: null, mood: null, instrumentation: null, time_signature: null, intro_end_ms: null,
  space_kind: null, weather_time: null, layer_role: null,
  sfx_category: null, color_accent: 'default',
  character_name: null, transcript_cue: null, delivery_style: null, linked_voice_preset_id: null
}

export const KEEPER_NOTES_MAX_LENGTH = 2000

/** The free texts, with the most characters that each one takes. An empty one is saved as null. */
export const METADATA_TEXTS = {
  artist: 200, album: 200, instrumentation: 200, character_name: 100, transcript_cue: 300
} as const satisfies Partial<Record<keyof AssetMetadata, number>>

/** The ones that are chosen from a list. */
export const METADATA_CHOICES = {
  era: ERAS, mythos_affinity: MYTHOS_AFFINITIES, mood: MOODS, time_signature: TIME_SIGNATURES, space_kind: SPACE_KINDS,
  weather_time: WEATHER_TIMES, layer_role: LAYER_ROLES, sfx_category: SFX_CATEGORIES, delivery_style: DELIVERY_STYLES
} as const satisfies Partial<Record<keyof AssetMetadata, readonly string[]>>

/** What was measured in the file. The levels are the ones of the cut, before the volume, and leave with it. */
export interface AssetMeasures {
  /** Of the whole file. */
  duration_ms: number | null
  measured_lufs: number | null
  /** In dBFS. */
  peak_db: number | null
}

export const MEASURE_RANGES = {
  duration_ms: { min: 0, max: 7 * 24 * 60 * 60 * 1000 },
  measured_lufs: { min: -100, max: 20 },
  peak_db: { min: -200, max: 40 }
} as const satisfies Record<keyof AssetMeasures, { min: number; max: number }>

/** A folder of sounds that may cross investigations. */
export interface Collection {
  id: number
  name: string
  /** Null when it is of no investigation, or when that one was deleted. */
  investigation_id: number | null
  /** UTC, as SQLite writes it: `YYYY-MM-DD HH:MM:SS`. */
  created_at: string
  asset_ids: number[]
}
export type CollectionInput = Pick<Collection, 'name' | 'investigation_id'>

export const COLLECTION_NAME_MAX_LENGTH = 80
/** In one change of many sounds, or in one collection. */
export const MAX_BATCH = 10_000
