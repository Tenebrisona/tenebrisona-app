import { DEFAULT_ASSET_METADATA } from '../asset-metadata.js'
import { DEFAULT_ASSET_SOUND } from '../asset-sound.js'
import type { Asset } from '../types/investigation.types.js'

/** What a sound has right after it is imported, for the fixtures of the tests. */
export const NEW_ASSET = {
  ...DEFAULT_ASSET_SOUND,
  ...DEFAULT_ASSET_METADATA,
  original_filename: null, created_at: null, duration_ms: null, measured_lufs: null, peak_db: null,
  spotify_uri: null, volume: 1, start_ms: 0, end_ms: null, bpm: null, key: null, first_sound_ms: null, tags: [], missing_flag: 0, file_size: null, credit: null,
  is_native_only: 0, cover_file: null, cover_source: null, cover_credit: null
} satisfies Omit<Asset, 'id' | 'title' | 'type' | 'file_path'>
