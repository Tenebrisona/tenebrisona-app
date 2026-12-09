import { DEFAULT_ASSET_METADATA } from '../shared/asset-metadata'
import { DEFAULT_ASSET_SOUND } from '../shared/asset-sound'
import type { Asset } from '../shared/types/investigation.types'

/** A sound that comes with the app, treated as a file of the library. Its id is negative: no file has one. */
export const appFile = (id: number, { title, type, volume }: Pick<Asset, 'title' | 'type' | 'volume'>): Asset => ({
  ...DEFAULT_ASSET_SOUND, ...DEFAULT_ASSET_METADATA,
  original_filename: null, created_at: null, duration_ms: null, measured_lufs: null, peak_db: null,
  id, title, type, volume, file_path: null, spotify_uri: null,
  start_ms: 0, end_ms: null, bpm: null, key: null, first_sound_ms: null, tags: [], missing_flag: 0, file_size: null, credit: null, is_native_only: 1,
  cover_file: null, cover_source: null, cover_credit: null
})
