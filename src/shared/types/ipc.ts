/**
 * Contract between the renderer and the main process. The preload script
 * implements it and the IPC handlers use its data types.
 */
import type { AppVersionInfo, UpdateCheckResult } from './app.types.js'
import type { Investigation, InvestigationSummary, Investigator, Asset, CoverCredit, Playlist, PlaylistItem, Scene, SessionLog } from './investigation.types.js'
import type { AppSettings } from './settings.types.js'
import type { NativeSoundConfig, NativeSoundId, NativeSoundUpdate, PackProblem } from '../native-sounds.js'
import type { AssetSound } from '../asset-sound.js'
import type { BoutEffect, BoutEffectUpdate, PsychologicalConfig, Stinger, StingerPoolId, StingerUpdate } from '../psychological.js'
import type { BoutKind } from './sanity.types.js'
import type { CustomVoiceData, CustomVoicePreset } from '../voice-presets.js'

export type InvestigationInput = Pick<Investigation, 'title' | 'type' | 'notes'>
export type InvestigatorData = Pick<Investigator, 'player_name' | 'character_name' | 'status' | 'mind'>
export type InvestigatorInput = InvestigatorData & Pick<Investigator, 'investigation_id'>
export type AssetImport = Pick<Asset, 'title' | 'type'> & {
  file_path: string
  /**
   * For a sound of the app, and not for the library. A file that is already in the
   * library stays there; without this, one that was only for the app joins it.
   */
  native_only?: boolean
}
/** Each file is imported once: `isNew` is false when `asset` was already in the library. */
export interface ImportResult {
  asset: Asset
  isNew: boolean
}
export type RelinkResult =
  | { status: 'relinked'; asset: Asset }
  | { status: 'canceled' }
  /** Not audio, or already in the library as another sound. `message` is in the language of the interface, for the screen. */
  | { status: 'refused'; message: string }

/** Why a missing sound was left as it was. */
export type UnresolvedReason =
  | 'not_found'
  /** There are files with its name, and none with its size. */
  | 'different_size'
  /** More than one file could be it, or one file could be two sounds. */
  | 'ambiguous'
  /** It went missing before the app recorded its size, so the name alone would be a guess. */
  | 'unknown_size'
  /** The file is already in the library as another sound. */
  | 'in_use'

export interface RelinkFolderResult {
  relinked: Asset[]
  unresolved: { asset_id: number; title: string; reason: UnresolvedReason }[]
}

export interface PackImportResult {
  /** Null when the manifest itself was refused. */
  pack_name: string | null
  /** `isNew` is false when the file was already in the library: it keeps its cut, type and volume. */
  mapped: { slot_id: NativeSoundId; asset: Asset; isNew: boolean }[]
  /** In the order of the manifest. */
  refused: PackProblem[]
  /** The slots that still use the sound of the app after the import. */
  synthetic: NativeSoundId[]
}

export type AssetCover = Pick<Asset, 'cover_file' | 'cover_source' | 'cover_credit'>
/** An image that a search found. The page never sees its address: it chooses by `id`. */
export interface CoverCandidate {
  id: string
  /** Data URL. */
  thumbnail: string
  credit: CoverCredit
}
export type CoverSearchResult =
  | { status: 'found'; candidates: CoverCandidate[] }
  | { status: 'nothing' }
  /** No internet, no answer in time, or too many searches. */
  | { status: 'unavailable' }
export type CoverUploadResult =
  | { status: 'saved'; cover: AssetCover }
  | { status: 'canceled' }
  /** `message` is in the language of the interface, for the screen. */
  | { status: 'refused'; message: string }
export interface CoverFound {
  asset_id: number
  cover: AssetCover
}
export const COVER_QUERY_MAX_LENGTH = 100

/** The two cut points always travel together. `tags` replaces the whole list. A null `bpm` or `key` clears it. */
export type AssetUpdate = Partial<Pick<Asset, 'title' | 'type' | 'volume' | 'tags' | 'bpm' | 'key'> & AssetSound> &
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

export type { AppVersionInfo, ChangelogSection, UpdateCheckResult } from './app.types.js'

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
  /** With `copyImportsToLibrary`, the asset uses a copy in the folder of the app. */
  importAsset: (data: AssetImport) => Promise<ImportResult>
  getAllAssets: () => Promise<Asset[]>
  updateAsset: (id: number, data: AssetUpdate) => Promise<void>
  deleteAsset: (id: number) => Promise<void>
  /** Looks for every file, updates `missing_flag` and returns the whole library. */
  checkAssetFiles: () => Promise<Asset[]>
  /** Asks where the file is now. Everything but the path stays: id, cut, volume, tags, BPM, key and links. */
  relinkAsset: (id: number) => Promise<RelinkResult>
  /** Asks for a folder and looks in it for every missing file, by name and size. Null if the Keeper gave up. */
  relinkAssetFolder: () => Promise<RelinkFolderResult | null>

  // Covers
  /** Only this text goes to the internet. The candidates of a search last until the next one. */
  searchCovers: (query: string) => Promise<CoverSearchResult>
  chooseCover: (assetId: number, candidateId: string) => Promise<AssetCover>
  /** Asks for an image of the computer. */
  uploadCover: (assetId: number) => Promise<CoverUploadResult>
  /** The app does not look for another one by itself. */
  removeCover: (assetId: number) => Promise<AssetCover>
  /** Runs for each cover that is found while nobody waits for it. */
  onCoverFound: (listener: (found: CoverFound) => void) => () => void

  // Native sounds
  /** Every slot, in the order of NATIVE_SOUND_IDS, with the defaults filled in. */
  getNativeSounds: () => Promise<NativeSoundConfig[]>
  /** The slots whose recording came with this copy of the app. The others use the synthesizer. */
  getNativeRecordings: () => Promise<NativeSoundId[]>
  /** Returns the slot as it is now. Without a `custom_asset_id`, `mode: 'custom'` is refused. */
  updateNativeSound: (slotId: NativeSoundId, data: NativeSoundUpdate) => Promise<NativeSoundConfig>
  /** Goes back to the defaults, and returns every slot. The sounds stay in the library. */
  resetNativeSounds: (slotIds: NativeSoundId | readonly NativeSoundId[] | 'all') => Promise<NativeSoundConfig[]>
  /** Asks for the manifest of a pack and links its files. Null if the Keeper gave up. */
  importNativeSoundPack: () => Promise<PackImportResult | null>

  // Psychological effects
  getPsychologicalConfig: () => Promise<PsychologicalConfig>
  /** Returns the bout as it is now. */
  updateBoutEffect: (kind: BoutKind, data: BoutEffectUpdate) => Promise<BoutEffect>
  /** Goes back to the defaults and empties the pool. The files stay. */
  resetPsychological: (poolId: StingerPoolId | 'all') => Promise<PsychologicalConfig>
  /** A file that is already in the pool is returned as it is. */
  addStinger: (poolId: StingerPoolId, assetId: number) => Promise<Stinger>
  updateStinger: (id: number, data: StingerUpdate) => Promise<Stinger>
  removeStinger: (id: number) => Promise<void>

  // Voice presets
  /** Only the ones that the Keeper created, oldest first. The native voices are in src/audio/voice-presets.ts. */
  getVoicePresets: () => Promise<CustomVoicePreset[]>
  createVoicePreset: (data: CustomVoiceData) => Promise<CustomVoicePreset>
  /** Omitted fields keep their value. */
  updateVoicePreset: (id: number, data: Partial<CustomVoiceData>) => Promise<CustomVoicePreset>
  deleteVoicePreset: (id: number) => Promise<void>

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

  /** If the music of the menu came with this copy of the app: it is not in the repository. Its URL is MENU_MUSIC_URL. */
  hasMenuMusic: () => Promise<boolean>

  // App
  getVersionInfo: () => Promise<AppVersionInfo>
  /** Never rejects for the network: without an answer it is `offline_or_unavailable`. */
  checkUpdates: () => Promise<UpdateCheckResult>
  /** In the browser. Rejects for what is not in EXTERNAL_LINKS. */
  openExternalUrl: (url: string) => Promise<void>

  // Lifecycle
  /** Closes the window as its own button does: what is not saved is saved first. */
  quitApp: () => Promise<void>
  /** Runs `save` before the window closes. False means that something was not saved. */
  onBeforeClose: (save: () => Promise<boolean>) => () => void

  // Session Log
  logEvent: (batch: SessionLogInput[]) => Promise<void>
  getSessionLog: (investigationId: number) => Promise<SessionLog[]>
  /** Asks where to save the timeline. Returns the path, or null if the Keeper gave up. */
  exportSession: (investigationId: number, format: ExportFormat) => Promise<string | null>
}
