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
}

export const ASSET_TYPES = ['music', 'ambience', 'sfx', 'voice'] as const
export type AssetType = (typeof ASSET_TYPES)[number]

export interface Asset {
  id: number
  title: string
  file_path: string | null
  spotify_uri: string | null
  type: AssetType
  volume: number
  /** Cut points; a null end means the end of the file. */
  start_ms: number
  end_ms: number | null
  bpm: number | null
  key: string | null
  tags: string[]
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
  'session_start',
  'session_end'
] as const

export type SessionEventType = (typeof SESSION_EVENT_TYPES)[number]
