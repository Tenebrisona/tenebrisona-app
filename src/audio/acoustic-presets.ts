import { DEFAULT_ASSET_SOUND } from '../shared/asset-sound'
import type { AssetSound } from '../shared/asset-sound'
import type { SpatialMotion } from '../shared/spatial'

export const ACOUSTIC_PRESET_IDS = ['original', 'door', 'gramophone', 'telephone', 'rlyeh', 'crypt'] as const
export type AcousticPresetId = (typeof ACOUSTIC_PRESET_IDS)[number]

/** Where the sound is, and how it is fired, are choices of the Keeper that no preset touches. */
type Kept = 'pan' | 'retrigger_mode' | 'duck_ambient' | keyof SpatialMotion
type Acoustics = Omit<AssetSound, Kept>

/** Loops have no jitter: what a preset has of it would be saved without being heard or seen. */
const JITTERS = ['pitch_jitter_cents', 'volume_jitter_db', 'pan_jitter'] as const satisfies readonly (keyof Acoustics)[]

const {
  fade_in_ms, fade_out_ms, pitch_semitones, filter_type, filter_hz, room_mix, vintage, pitch_jitter_cents, volume_jitter_db, pan_jitter
} = DEFAULT_ASSET_SOUND
const ORIGINAL: Acoustics = {
  fade_in_ms, fade_out_ms, pitch_semitones, filter_type, filter_hz, room_mix, vintage, pitch_jitter_cents, volume_jitter_db, pan_jitter
}

const PRESETS: Record<AcousticPresetId, Acoustics> = {
  original: ORIGINAL,
  // Wood lets the lows through
  door: { ...ORIGINAL, filter_type: 'lowpass', filter_hz: 450, volume_jitter_db: 1 },
  // The horn has some body, and no two turns of the crank are the same
  gramophone: { ...ORIGINAL, filter_type: 'bandpass', filter_hz: 900, vintage: 0.8, fade_in_ms: 300, pitch_jitter_cents: 30, volume_jitter_db: 1 },
  // Thinner than the horn
  telephone: { ...ORIGINAL, filter_type: 'bandpass', filter_hz: 1900, volume_jitter_db: 1.5 },
  rlyeh: {
    ...ORIGINAL, filter_type: 'lowpass', filter_hz: 280, room_mix: 0.5, pitch_semitones: -5, fade_in_ms: 800, fade_out_ms: 1500,
    pitch_jitter_cents: 100, volume_jitter_db: 2, pan_jitter: 0.4
  },
  // The stone answers, and keeps the highs
  crypt: {
    ...ORIGINAL, filter_type: 'lowpass', filter_hz: 900, room_mix: 0.6, pitch_semitones: -2, fade_in_ms: 100, fade_out_ms: 2000,
    pitch_jitter_cents: 20, volume_jitter_db: 2, pan_jitter: 0.2
  }
}

export interface PresetOptions {
  /** Effects and voices are fired; the others loop. */
  isEffect: boolean
}

function acousticsOf(id: AcousticPresetId, { isEffect }: PresetOptions): Partial<Acoustics> {
  const acoustics: Partial<Acoustics> = { ...PRESETS[id] }
  if (!isEffect) for (const jitter of JITTERS) delete acoustics[jitter]
  return acoustics
}

export const applyAcousticPreset = (sound: AssetSound, id: AcousticPresetId, options: PresetOptions): AssetSound =>
  ({ ...sound, ...acousticsOf(id, options) })

/** The preset that the sound is equal to, or null for one with other settings. */
export function acousticPresetOf(sound: AssetSound, options: PresetOptions): AcousticPresetId | null {
  const isEqual = (id: AcousticPresetId) =>
    Object.entries(acousticsOf(id, options)).every(([key, value]) => sound[key as keyof Acoustics] === value)
  return ACOUSTIC_PRESET_IDS.find(isEqual) ?? null
}
