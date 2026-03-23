/**
 * Contract between the renderer and the main process. The preload script
 * implements it and the IPC handlers use its data types.
 */
import type { Investigation, InvestigationSummary, Investigator, Asset, Playlist, PlaylistItem, Scene, SessionLog } from './investigation.types.js'
import type { AppSettings } from './settings.types.js'

export type InvestigationInput = Pick<Investigation, 'title' | 'type' | 'notes'>
export type InvestigatorData = Pick<Investigator, 'player_name' | 'character_name' | 'status' | 'mind'>
export type InvestigatorInput = InvestigatorData & Pick<Investigator, 'investigation_id'>
export type AssetImport = Pick<Asset, 'title' | 'type'> & { file_path: string }
/** Each file is imported once: `isNew` is false when `asset` was already in the library. */
export interface ImportResult {
  asset: Asset
  isNew: boolean
}
/** The two cut points always travel together. `tags` replaces the whole list. A null `bpm` or `key` clears it. */
export type AssetUpdate = Partial<Pick<Asset, 'title' | 'type' | 'volume' | 'tags' | 'bpm' | 'key'>> &
  (Pick<Asset, 'start_ms' | 'end_ms'> | { start_ms?: undefined; end_ms?: undefined })
export type PlaylistInput = Omit<Playlist, 'id' | 'items'>
export type PlaylistUpdate = Pick<Playlist, 'name' | 'mode'>
export type PlaylistItemInput = Omit<PlaylistItem, 'id'>
export type SceneData = Pick<Scene, 'name' | 'steps'>
export type SceneInput = SceneData & Pick<Scene, 'investigation_id'>
/** `timestamp` is when the event happened, in ISO 8601 (UTC). */
export type SessionLogInput = Omit<SessionLog, 'id'>

export const EXPORT_FORMATS = ['markdown', 'json'] as const
export type ExportFormat = (typeof EXPORT_FORMATS)[number]

/** Why the database could not be opened. */
export interface DatabaseFailure {
  reason: 'unreadable' | 'backup' | 'migration'
  /** Technical message, for support. */
  detail: string
  path: string
  /** Copy made before the migration that failed. */
  backup: string | null
}

export interface TenebrisonaAPI {
  // Database
  /** Null when it is ready. After a failure, checking again tries to open it again. */
  checkDatabase: () => Promise<DatabaseFailure | null>

  // Settings
  getSettings: () => Promise<AppSettings>
  updateSettings: (data: Partial<AppSettings>) => Promise<void>

  // Investigations
  /** Includes the archived ones. */
  getInvestigations: () => Promise<InvestigationSummary[]>
  createInvestigation: (data: InvestigationInput) => Promise<InvestigationSummary>
  updateInvestigation: (id: number, data: Partial<InvestigationInput>) => Promise<void>
  setInvestigationArchived: (id: number, archived: boolean) => Promise<void>
  /** Also deletes its investigators, playlists, scenes and session log. */
  deleteInvestigation: (id: number) => Promise<void>

  // Investigators
  getInvestigators: (investigationId: number) => Promise<Investigator[]>
  createInvestigator: (data: InvestigatorInput) => Promise<Investigator>
  /** Rejects with "not found" if it was deleted. */
  updateInvestigator: (id: number, data: InvestigatorData) => Promise<void>
  deleteInvestigator: (id: number) => Promise<void>

  // Assets
  importAsset: (data: AssetImport) => Promise<ImportResult>
  getAllAssets: () => Promise<Asset[]>
  updateAsset: (id: number, data: AssetUpdate) => Promise<void>
  deleteAsset: (id: number) => Promise<void>

  // Playlists
  createPlaylist: (data: PlaylistInput) => Promise<Playlist>
  getPlaylists: (investigationId: number) => Promise<Playlist[]>
  updatePlaylist: (id: number, data: PlaylistUpdate) => Promise<void>
  deletePlaylist: (id: number) => Promise<void>
  /** `itemIds` must have every item of the playlist, once, in the new order. */
  reorderPlaylist: (id: number, itemIds: number[]) => Promise<void>
  addPlaylistItem: (data: PlaylistItemInput) => Promise<PlaylistItem>
  removePlaylistItem: (itemId: number) => Promise<void>

  // Scenes
  getScenes: (investigationId: number) => Promise<Scene[]>
  createScene: (data: SceneInput) => Promise<Scene>
  /** Replaces the name and every step. */
  updateScene: (id: number, data: SceneData) => Promise<void>
  deleteScene: (id: number) => Promise<void>

  // Files
  getPathForFile: (file: File) => string

  // Audio
  downloadAudio: (uri: string) => Promise<{ filePath: string; title: string }>

  // Lifecycle
  /** Runs `save` before the window closes. False means that something was not saved. */
  onBeforeClose: (save: () => Promise<boolean>) => () => void

  // Session Log
  logEvent: (batch: SessionLogInput[]) => Promise<void>
  getSessionLog: (investigationId: number) => Promise<SessionLog[]>
  /** Asks where to save the timeline. Returns the path, or null if the Keeper gave up. */
  exportSession: (investigationId: number, format: ExportFormat) => Promise<string | null>
}
