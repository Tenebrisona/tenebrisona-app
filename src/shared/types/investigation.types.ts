import type { MythosLevel } from './audio.types.js'
import type { ChaseMusicMode, ChaseStyle } from './chase.types.js'
import type { AssetMeasures, AssetMetadata, Era } from '../asset-metadata.js'
import type { AssetSound } from '../asset-sound.js'
import type { MusicalKey } from '../harmony.js'
import type { Mind } from './sanity.types.js'
import type { Vital } from './vital.types.js'

export const TITLE_MAX_LENGTH = 200
/** The dossier of an investigation. */
export const NOTES_MAX_LENGTH = 20_000

/** Which sounds go to Ao Vivo: the ones the Keeper chose, the ones of the linked collection, or the whole library. */
export const SOUNDBOARD_SCOPES = ['curated', 'collection', 'all'] as const
export type SoundboardScope = (typeof SOUNDBOARD_SCOPES)[number]

export interface Investigation {
  id: number
  title: string
  type: 'oneshot' | 'campaign'
  /** UTC, as SQLite writes it: `YYYY-MM-DD HH:MM:SS`. */
  created_at: string
  archived: 0 | 1
  /** Empty when there are no notes. */
  notes: string
  era: Era | null
  /** Null when there is none, or when it was deleted. */
  default_collection_id: number | null
  soundboard_scope: SoundboardScope
  /** 0 takes the voice of the Keeper out of Ao Vivo. */
  live_voice_enabled: 0 | 1
  /** Where its chases happen. */
  chase_style: ChaseStyle
  chase_music_mode: ChaseMusicMode
  /** For 'playlist'. Null when none was chosen, or when it was deleted: then the music of the scene goes on. */
  chase_playlist_id: number | null
  /** The same, for 'track'. */
  chase_music_asset_id: number | null
  /** UTC, as `created_at`. Null until it is opened. */
  last_opened_at: string | null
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
  /** When the last play started, in UTC, as SQLite writes it. */
  last_session_at: string | null
  /** Sounds that its playlists, scenes or repertoire use, and whose file was not found. */
  missing_asset_count: number
}

/** What the Keeper put on the table for one investigation. */
export interface InvestigationLoadout {
  /** Loops and effects, in order. The first nine effects have the keys. */
  asset_ids: number[]
  /** Voices of the studio. Empty shows them all. */
  voice_preset_ids: number[]
}

export const INVESTIGATOR_STATUSES = ['alive', 'dead', 'insane'] as const

export interface Investigator extends Vital {
  id: number
  investigation_id: number
  player_name: string
  character_name: string
  /** Same as `mind.sanity`. */
  sanity: number
  status: (typeof INVESTIGATOR_STATUSES)[number]
  /** 0 when the player is away today: out of Ao Vivo and of the Sanity of the group. */
  in_session: 0 | 1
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
  /** Where the silence at the beginning of the file ends. The bars are counted from here. Null until the sound is analysed. */
  first_sound_ms: number | null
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
  /** 0 for one that only serves the scenes. */
  show_in_live: 0 | 1
  position: number
  /** About how long two tracks overlap, before it is fitted to whole bars. 0 is a dry cut. */
  crossfade_ms: number
  /** In order of play. */
  items: PlaylistItem[]
}

export const PLAYLIST_CROSSFADE_MS = { min: 0, max: 10_000, step: 500, default: 3000 } as const

export interface PlaylistItem {
  id: number
  playlist_id: number
  asset_id: number
  position: number
}

export const SCENE_ASSET_STEPS = ['effect', 'loop_start', 'loop_stop'] as const
export const SCENE_PLAIN_STEPS = ['stop_all', 'vacuum_on', 'vacuum_off'] as const
/** `cue` waits for the GO of the Keeper, and `atmosphere` goes to a continuous scene. */
export const SCENE_STEP_KINDS = [...SCENE_ASSET_STEPS, ...SCENE_PLAIN_STEPS, 'level', 'atmosphere', 'cue'] as const
export type SceneStepKind = (typeof SCENE_STEP_KINDS)[number]

export const SCENE_MAX_STEPS = 50
export const SCENE_MAX_DELAY_MS = 10 * 60 * 1000

/** `delay_ms` is the wait after the previous step, after the GO of a cue, or after the button for the first one. A cue has none. */
export type SceneStep = { delay_ms: number } & (
  | { kind: (typeof SCENE_ASSET_STEPS)[number]; asset_id: number }
  | { kind: (typeof SCENE_PLAIN_STEPS)[number] }
  | { kind: 'level'; level: MythosLevel }
  | { kind: 'atmosphere'; scene_id: number }
  | { kind: 'cue' }
)

export const SCENE_KINDS = ['sequential', 'continuous'] as const
export type SceneKind = (typeof SCENE_KINDS)[number]
export const SCENE_NOTES_MAX_LENGTH = 300

interface SceneBase {
  id: number
  investigation_id: number
  name: string
  /** When to use it, for the Keeper. */
  notes: string
  /** 0 keeps it in Preparo, without a key in Ao Vivo. */
  show_in_live: 0 | 1
  position: number
}

/** A macro: one button that takes its steps in order. */
export interface SequentialScene extends SceneBase {
  kind: 'sequential'
  /** Empty when every sound it used was removed from the library. */
  steps: SceneStep[]
}

/** What a continuous scene does with the music. */
export const SCENE_MUSIC_MODES = ['playlist', 'track', 'keep', 'silence'] as const
export type SceneMusicMode = (typeof SCENE_MUSIC_MODES)[number]

/** The levels of the Mythos Meter as bits: 1 is level I, 2 is level II and 4 is level III. */
export const ALL_MYTHOS_MASK = 7

/** A sound inside a continuous scene. */
export interface SceneLayer {
  asset_id: number
  /** From 0 to 1, over the volume that the sound has in the library, which never changes. */
  volume: number
  enabled: 0 | 1
  /** The levels where it is heard, from 1 to `ALL_MYTHOS_MASK`: never none. */
  levels_mask: number
}

export const SCENE_MAX_LAYERS = 12
export const SCENE_MAX_STEMS = 8
export const SCENE_MAX_STINGS = 40
export const SCENE_CROSSFADE_MS = { min: 500, max: 8000, default: 2500 } as const
export const STING_INTERVAL_S = { min: 1, max: 600 } as const

/** The atmosphere of a place, held until the Keeper stops it or goes to another one. */
export interface ContinuousScene extends SceneBase {
  kind: 'continuous'
  music_mode: SceneMusicMode
  /** Null in the other modes, or when the playlist was deleted. */
  playlist_id: number | null
  music_asset_id: number | null
  music_volume: number
  /** 1 plays `music_stems` in the place of what `music_mode` says. */
  use_music_stems: 0 | 1
  /** Layers of one music, which play in step. The level of the Mythos Meter opens and closes each one. */
  music_stems: SceneLayer[]
  /** 1 silences what the app itself plays at levels II and III, but never the vacuum. */
  replaces_mythos_layers: 0 | 1
  /** Null keeps the level. */
  mythos_level: MythosLevel | null
  ambience_layers: SceneLayer[]
  /** One of them plays now and then. */
  stings: SceneLayer[]
  /** The wait between two stings is drawn from here. */
  sting_min_interval_s: number
  sting_max_interval_s: number
  /** 1 makes the stings come sooner at levels II and III. */
  sting_mythos_scale: 0 | 1
  /** 1 makes the stings that have no way of their own move around the room. */
  spatial_stings: 0 | 1
  crossfade_ms: number
}

export type Scene = SequentialScene | ContinuousScene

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
  'continuous_scene_started',
  'continuous_scene_stopped',
  'continuous_scene_sting',
  'session_start',
  'session_end',
  'session_pause',
  'session_resume',
  'sanity_undone',
  'whisper_sent',
  'chase_started',
  'chase_obstacle',
  'chase_escaped',
  'chase_caught',
  'note_jotted',
  'letter_sent',
  'letter_received',
  'vital_change',
  'epilogue_step',
  'chapter_closed'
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
