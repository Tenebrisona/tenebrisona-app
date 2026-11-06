import type { MythosLevel } from './audio.types.js'
import type { AssetMeasures, AssetMetadata } from '../asset-metadata.js'
import type { AssetSound } from '../asset-sound.js'
import type { MusicalKey } from '../harmony.js'
import type { Mind } from './sanity.types.js'

export const TITLE_MAX_LENGTH = 200
export const NOTES_MAX_LENGTH = 500

export interface Investigation {
  id: number
  title: string
  type: 'oneshot' | 'campaign'
  /** UTC, as SQLite writes it: `YYYY-MM-DD HH:MM:SS`. */
  created_at: string
  archived: 0 | 1
  /** Empty when there are no notes. */
  notes: string
}

/** An investigation with totals read from its related tables. */
export interface InvestigationSummary extends Investigation {
  investigator_count: number
  insane_count: number
  dead_count: number
  /** Sanity of the investigators who are not dead; null when there are none. */
  average_sanity: number | null
  lowest_sanity: number | null
  playlist_count: number
  scene_count: number
  event_count: number
}

export const INVESTIGATOR_STATUSES = ['alive', 'dead', 'insane'] as const

export interface Investigator {
  id: number
  investigation_id: number
  player_name: string
  character_name: string
  /** Same as `mind.sanity`. */
  sanity: number
  status: (typeof INVESTIGATOR_STATUSES)[number]
  mind: Mind
  /** Its actor in the virtual tabletop. Null until they are paired. */
  external_id: string | null
}

export const EXTERNAL_ID_MAX_LENGTH = 100

export const ASSET_TYPES = ['music', 'ambience', 'sfx', 'voice'] as const
export type AssetType = (typeof ASSET_TYPES)[number]

/** Who made a sound that came in a pack. */
export interface AssetCredit {
  pack_name: string
  license: string
  source_url: string
  author: string
}

/** Where a cover came from. The last two have no image, and are not looked for again. */
export const COVER_SOURCES = ['embedded', 'folder', 'web', 'upload', 'none', 'removed'] as const
export type CoverSource = (typeof COVER_SOURCES)[number]

/** Who made an image that came from the internet. */
export interface CoverCredit {
  title: string
  author: string
  license: string
  source_url: string
}

export interface Asset extends AssetSound, AssetMetadata, AssetMeasures {
  id: number
  title: string
  /** The name that the file had when it was imported, with its extension. Null for what came before that was recorded. */
  original_filename: string | null
  /** UTC, as SQLite writes it. Null for what came before that was recorded. */
  created_at: string | null
  file_path: string | null
  spotify_uri: string | null
  type: AssetType
  volume: number
  /** Cut points; a null end means the end of the file. */
  start_ms: number
  end_ms: number | null
  /** Null when unknown or when the sound has no clear pulse; the same for the key. */
  bpm: number | null
  key: MusicalKey | null
  tags: string[]
  /** 1 when the file was not found in the last check. */
  missing_flag: 0 | 1
  /** In bytes; null until the file is checked for the first time. */
  file_size: number | null
  /** Null for a sound that did not come in a pack. */
  credit: AssetCredit | null
  /** 1 for what only serves the sounds of the app: it stays out of the library and of the campaigns. */
  is_native_only: 0 | 1
  /** Name of the image in the folder of covers. It changes with the image. */
  cover_file: string | null
  /** Null until someone looks for a cover. */
  cover_source: CoverSource | null
  cover_credit: CoverCredit | null
}

export const PLAYLIST_MODES = ['loop', 'oneshot'] as const
export type PlaylistMode = (typeof PLAYLIST_MODES)[number]

export interface Playlist {
  id: number
  investigation_id: number
  name: string
  /** What happens after the last track: 'loop' starts again and 'oneshot' stops. */
  mode: PlaylistMode
  /** In order of play. */
  items: PlaylistItem[]
}

export interface PlaylistItem {
  id: number
  playlist_id: number
  asset_id: number
  position: number
}

export const SCENE_ASSET_STEPS = ['effect', 'loop_start', 'loop_stop'] as const
export const SCENE_PLAIN_STEPS = ['stop_all', 'vacuum_on', 'vacuum_off'] as const
export const SCENE_STEP_KINDS = [...SCENE_ASSET_STEPS, ...SCENE_PLAIN_STEPS, 'level'] as const
export type SceneStepKind = (typeof SCENE_STEP_KINDS)[number]

export const SCENE_MAX_STEPS = 50
export const SCENE_MAX_DELAY_MS = 10 * 60 * 1000

/** `delay_ms` is the wait after the previous step, or after the button for the first one. */
export type SceneStep = { delay_ms: number } & (
  | { kind: (typeof SCENE_ASSET_STEPS)[number]; asset_id: number }
  | { kind: (typeof SCENE_PLAIN_STEPS)[number] }
  | { kind: 'level'; level: MythosLevel }
)

/** A macro: one button that takes its steps in order. */
export interface Scene {
  id: number
  investigation_id: number
  name: string
  /** Empty when every sound it used was removed from the library. */
  steps: SceneStep[]
}

export interface SessionLog {
  id: number
  investigation_id: number
  timestamp: string
  event_type: SessionEventType
  payload_json: string | null
}

export const SESSION_EVENT_TYPES = [
  'sanity_change',
  'threshold_crossed',
  'madness_triggered',
  'mythos_level_change',
  'track_played',
  'sfx_fired',
  'push_roll_start',
  'push_roll_success',
  'push_roll_fail',
  'scene_started',
  'scene_canceled',
  'session_start',
  'session_end',
  'session_pause',
  'session_resume',
  'sanity_undone',
  'whisper_sent'
] as const

export type SessionEventType = (typeof SESSION_EVENT_TYPES)[number]

/** Payload of `sanity_undone`. The event that it cancels stays in the log. */
export interface SanityUndonePayload {
  investigatorId: number
  name: string
  /** Sanity right before and right after the correction. */
  from: number
  to: number
  /** The `sanity_change` that was canceled. */
  undone: {
    /** Null while the event is not in the database yet; then the time and the investigator identify it. */
    id: number | null
    /** ISO 8601 (UTC). */
    timestamp: string
    from: number
    to: number
  }
}
