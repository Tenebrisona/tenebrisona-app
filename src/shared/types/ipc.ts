/**
 * Contract between the renderer and the main process. The preload script
 * implements it and the IPC handlers use its data types.
 */
import type { AppVersionInfo, UpdateState } from './app.types.js'
import type { BackupStatus, RestoreResult } from './backup.types.js'
import type { ContinuousScene, Investigation, InvestigationLoadout, InvestigationSummary, Investigator, Asset, AssetType, CoverCredit, Playlist, PlaylistItem, Scene, SequentialScene, SessionLog } from './investigation.types.js'
import type { AppSettings, GlobalShortcutMode } from './settings.types.js'
import type { GlobalShortcutId } from '../global-shortcuts.js'
import type { AppStingerId } from '../app-stingers.js'
import type { ChaseRecordingId } from '../native-recordings.js'
import type { NativeSoundConfig, NativeSoundId, NativeSoundUpdate, PackProblem } from '../native-sounds.js'
import type { AssetMeasures, AssetMetadata, Collection, CollectionInput } from '../asset-metadata.js'
import type { AssetSound } from '../asset-sound.js'
import type { BoutEffect, BoutEffectUpdate, BoutTrack, BoutTrackUpdate, PsychologicalConfig, Stinger, StingerPoolId, StingerUpdate } from '../psychological.js'
import type { BoutKind } from './sanity.types.js'
import type { CustomVoiceData, CustomVoicePreset } from '../voice-presets.js'
import type { VttBridgeChange, VttBridgeStatus, VttIncomingEvent, VttLobby, VttModuleExport, VttStateSnapshot } from './vtt.types.js'
import type { DiscordStatus } from './discord.types.js'
import type { PhoneActMessage, PhoneSheet, WhisperCue, WhisperLoss, WhisperReceipt, WhisperRouting, WhisperServerStatus } from './whisper.types.js'

/** What is left out takes the default, or keeps its value in an update. */
export type InvestigationInput = Pick<Investigation, 'title' | 'type' | 'notes'> &
  Partial<Pick<Investigation, 'era' | 'default_collection_id' | 'soundboard_scope' | 'live_voice_enabled' |
    'chase_style' | 'chase_music_mode' | 'chase_playlist_id' | 'chase_music_asset_id'>>
export type NewInvestigation = InvestigationInput & {
  /** Makes a collection with its title, and links it: Ao Vivo starts with the sounds of that collection only. */
  create_collection?: boolean
}
export type InvestigatorData = Pick<Investigator, 'player_name' | 'character_name' | 'status' | 'mind'> &
  /** Omitted, it stays as it is. */
  Partial<Pick<Investigator, 'external_id' | 'in_session' | 'vital' | 'held_rounds'>>
export type InvestigatorInput = InvestigatorData & Pick<Investigator, 'investigation_id'>
export type AssetImport = Pick<Asset, 'title'> & {
  /** 'auto' lets the app say it, from the file. The answer has the type that it chose. */
  type: AssetType | 'auto'
  file_path: string
  /** What the page measured. A file without it is never taken for an effect. */
  duration_ms?: number | null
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
export type DownloadResult =
  /** `duration_ms` is null when the site does not tell. */
  | { status: 'downloaded'; filePath: string; title: string; duration_ms: number | null }
  /** yt-dlp is not installed. */
  | { status: 'missing_tool' }
  /** The Keeper gave up. */
  | { status: 'canceled' }
  /** It went on for longer than any sound needs. */
  | { status: 'timed_out' }
  | { status: 'failed' }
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

/** The files that came with this copy of the app. */
export interface AppRecordings {
  slots: NativeSoundId[]
  /** The ones that a slot of the chase has for a terrain. */
  chases: ChaseRecordingId[]
  stingers: AppStingerId[]
}

export interface PackImportResult {
  /** Null when the manifest itself was refused. */
  pack_name: string | null
  /** `isNew` is false when the file was already in the library: it keeps its cut, type and volume. */
  mapped: { slot_id: NativeSoundId; asset: Asset; isNew: boolean }[]
  /** Every sound that the pack brought or uses, with the ones of `mapped`. */
  assets: Asset[]
  /** Slots with the sound of the app and the settings of the pack. */
  adjusted: number
  /** Bouts whose mix changed. */
  bouts: number
  /** Only the new ones, as the voices: what was already there does not repeat. */
  stingers: number
  voices: number
  /** In the order of the manifest. */
  refused: PackProblem[]
  /** The slots that still use the sound of the app after the import. */
  synthetic: NativeSoundId[]
}

export type VoiceImportResult =
  | { status: 'imported'; voice: CustomVoicePreset }
  | { status: 'canceled' }
  | { status: 'refused'; message: string }

export type PackExportResult =
  /** `missing` has the titles of the sounds that are not on the disk, and stayed out. */
  | { status: 'exported'; folder: string; slots: number; bouts: number; stingers: number; voices: number; missing: string[] }
  /** Everything is as it came. */
  | { status: 'empty'; missing: string[] }
  | { status: 'canceled' }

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
export const COVER_STYLES = ['all', 'photo', 'art'] as const
export type CoverStyle = (typeof COVER_STYLES)[number]
export const MAX_COVER_PAGE = 20
export interface CoverSearchOptions {
  /** 'all' when omitted. */
  style?: CoverStyle
  /** From 1, which is the default. */
  page?: number
}
/** The ones that need a key of the Keeper. */
export const COVER_KEY_PROVIDERS = ['pexels', 'pixabay'] as const
export type CoverKeyProvider = (typeof COVER_KEY_PROVIDERS)[number]
export const COVER_KEY_MAX_LENGTH = 200
/** Which ones have a key. The key itself never comes to the page. */
export type CoverKeys = Record<CoverKeyProvider, boolean>

/** Every place that uses a sound, and would lose it. */
export interface AssetUsage {
  /** The ones of the playlists, of the scenes, of the repertoires and of the chases, once each. */
  investigations: { id: number; title: string }[]
  playlists: AssetPlace[]
  scenes: AssetPlace[]
  /** The investigations that chose it for Ao Vivo. */
  soundboards: { id: number; title: string }[]
  /** The investigations that chose it for their chases. */
  chases: { id: number; title: string }[]
  nativeSlots: NativeSoundId[]
  psychologicalPools: StingerPoolId[]
  /** The bouts that have it as one of their musics. */
  boutMusic: BoutKind[]
}
export interface AssetPlace {
  id: number
  name: string
  investigation_id: number
  /** Its title. */
  investigation: string
}

/** The two cut points always travel together, and a new cut clears the measured levels. `tags` replaces the whole list. Null clears a field. */
export type AssetUpdate = Partial<Pick<Asset, 'title' | 'type' | 'volume' | 'tags' | 'bpm' | 'key' | 'first_sound_ms'> & AssetSound & AssetMetadata & AssetMeasures> &
  (Pick<Asset, 'start_ms' | 'end_ms'> | { start_ms?: undefined; end_ms?: undefined })
/** The same change to many sounds. What belongs to one sound, such as its title and its cut, is not here. */
export type AssetBatchPatch = Partial<
  Pick<Asset, 'type' | 'era' | 'intensity' | 'favorite' | 'mythos_affinity' | 'mood' | 'space_kind' | 'sfx_category' | 'color_accent'>
> & {
  /** Refused for all when one of the sounds would have more than MAX_TAGS. */
  add_tags?: string[]
  remove_tags?: string[]
  add_to_collection?: number
  remove_from_collection?: number
}
export type PlaylistUpdate = Pick<Playlist, 'name' | 'mode'> & Partial<Pick<Playlist, 'show_in_live' | 'crossfade_ms'>>
export type PlaylistInput = PlaylistUpdate & Pick<Playlist, 'investigation_id'>
export type PlaylistItemInput = Omit<PlaylistItem, 'id'>
type SceneFields<T extends Scene> = Pick<T, 'name'> & Partial<Pick<T, 'notes' | 'show_in_live'>>
/** Without a kind, it is a sequence of steps. The fields that are left out keep their value. */
export type SceneData =
  | (SceneFields<SequentialScene> & Pick<SequentialScene, 'steps'> & Partial<Pick<SequentialScene, 'kind'>>)
  | (SceneFields<ContinuousScene> & Omit<ContinuousScene, 'id' | 'investigation_id' | 'position' | 'name' | 'notes' | 'show_in_live'>)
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

export type { AppVersionInfo, ChangelogSection, UpdateCheckResult, UpdateState } from './app.types.js'

export interface TenebrisonaAPI {
  // Database
  /** Null when it is ready. After a failure, checking again tries to open it again. */
  checkDatabase: () => Promise<DatabaseFailure | null>

  // Backups
  getBackupStatus: () => Promise<BackupStatus>
  /** Rejects when it cannot be made. */
  createBackup: () => Promise<BackupStatus>
  /** Asks for a folder, which gets a copy of each backup from here on. Null if the Keeper gave up. */
  chooseBackupMirror: () => Promise<BackupStatus | null>
  /** What is already there stays. */
  removeBackupMirror: () => Promise<BackupStatus>
  openBackupFolder: () => Promise<void>
  /** By its name or, with null, asks for the file. Closes the app as its own button does, and opens it again with the copy. */
  restoreBackup: (name: string | null) => Promise<RestoreResult>

  // Diagnostics
  /** Puts in the clipboard the versions and the last failures, without the name of the user. Nothing goes to the internet. */
  copyDiagnostics: () => Promise<void>
  /** Shows the folder of the log in the file manager. */
  openLogFolder: () => Promise<void>

  // Settings
  getSettings: () => Promise<AppSettings>
  updateSettings: (data: Partial<AppSettings>) => Promise<void>

  // Investigations
  /** Includes the archived ones. */
  getInvestigations: () => Promise<InvestigationSummary[]>
  createInvestigation: (data: NewInvestigation) => Promise<InvestigationSummary>
  updateInvestigation: (id: number, data: Partial<InvestigationInput>) => Promise<void>
  setInvestigationArchived: (id: number, archived: boolean) => Promise<void>
  /** Also deletes its investigators, playlists, scenes and session log. */
  deleteInvestigation: (id: number) => Promise<void>

  /** A copy with its playlists, scenes, repertoire and voices. The people and the timeline stay with the first one. No file is copied. */
  duplicateInvestigation: (id: number) => Promise<InvestigationSummary>
  /** Remembers that it was opened now. */
  touchInvestigation: (id: number) => Promise<void>
  getInvestigationLoadout: (id: number) => Promise<InvestigationLoadout>
  /** Replaces the whole list, in this order. */
  setInvestigationSoundboard: (id: number, assetIds: number[]) => Promise<void>
  /** Replaces the whole list. */
  setInvestigationVoices: (id: number, voicePresetIds: number[]) => Promise<void>

  // Investigators
  getInvestigators: (investigationId: number) => Promise<Investigator[]>
  createInvestigator: (data: InvestigatorInput) => Promise<Investigator>
  /** Rejects with "not found" if it was deleted. */
  updateInvestigator: (id: number, data: InvestigatorData) => Promise<void>
  deleteInvestigator: (id: number) => Promise<void>

  // Assets
  /** With `copyImportsToLibrary`, the asset uses a copy in the folder of the app. What the file says of itself is better than its name. */
  importAsset: (data: AssetImport) => Promise<ImportResult>
  getAllAssets: () => Promise<Asset[]>
  updateAsset: (id: number, data: AssetUpdate) => Promise<void>
  deleteAsset: (id: number) => Promise<void>
  getAssetUsage: (id: number) => Promise<AssetUsage>
  /** Every sound that some playlist, scene or effect uses. */
  getUsedAssetIds: () => Promise<number[]>
  /** All of them or none. Returns the sounds as they are now. */
  batchUpdateAssets: (ids: number[], patch: AssetBatchPatch) => Promise<Asset[]>
  /** All of them or none. */
  batchDeleteAssets: (ids: number[]) => Promise<void>
  /** Keeps where each moment of a long file is, from `encodeSeekIndex`. False when the file changed since it was read. */
  saveSeekIndex: (id: number, index: ArrayBuffer) => Promise<boolean>
  /** Looks for every file, updates `missing_flag` and returns the whole library. */
  checkAssetFiles: () => Promise<Asset[]>
  /** Asks where the file is now. Everything but the path stays: id, cut, volume, tags, BPM, key and links. */
  relinkAsset: (id: number) => Promise<RelinkResult>
  /** Asks for a folder and looks in it for every missing file, by name and size. Null if the Keeper gave up. */
  relinkAssetFolder: () => Promise<RelinkFolderResult | null>

  // Collections
  getCollections: () => Promise<Collection[]>
  createCollection: (data: CollectionInput) => Promise<Collection>
  updateCollection: (id: number, data: Partial<CollectionInput>) => Promise<Collection>
  /** The sounds stay in the library. */
  deleteCollection: (id: number) => Promise<void>
  /** Replaces the whole list. */
  setCollectionAssets: (id: number, assetIds: number[]) => Promise<Collection>

  // Covers
  /** Only this text goes to the internet. The candidates last until the search for another text or style; the next pages add to them. */
  searchCovers: (query: string, options?: CoverSearchOptions) => Promise<CoverSearchResult>
  chooseCover: (assetId: number, candidateId: string) => Promise<AssetCover>
  /** Asks for an image of the computer. */
  uploadCover: (assetId: number) => Promise<CoverUploadResult>
  /** For an image that was dropped or pasted. Its bytes say what it is, whatever its name. */
  setCoverFromBytes: (assetId: number, bytes: Uint8Array) => Promise<CoverUploadResult>
  /** Looks again, in the background, for the ones that nobody found. Without a list, for the whole library. Returns how many. */
  retryMissingCovers: (assetIds?: number[]) => Promise<number>
  /** From here to `endCoverEdit`, the image that the sound had is kept. */
  beginCoverEdit: (assetId: number) => Promise<void>
  /** Without `keep`, the sound gets back the cover from before. Returns the one it has now, or null when the sound is gone. */
  endCoverEdit: (assetId: number, keep: boolean) => Promise<AssetCover | null>
  getCoverKeys: () => Promise<CoverKeys>
  /** Null removes it. */
  setCoverKey: (provider: CoverKeyProvider, key: string | null) => Promise<CoverKeys>
  /** The app does not look for another one by itself. */
  removeCover: (assetId: number) => Promise<AssetCover>
  /** Runs for each cover that is found while nobody waits for it. */
  onCoverFound: (listener: (found: CoverFound) => void) => () => void

  // Native sounds
  /** Every slot, in the order of NATIVE_SOUND_IDS, with the defaults filled in. */
  getNativeSounds: () => Promise<NativeSoundConfig[]>
  /** What came with this copy of the app. A slot without its recording uses the synthesizer. */
  getNativeRecordings: () => Promise<AppRecordings>
  /** Returns the slot as it is now. Without a `custom_asset_id`, `mode: 'custom'` is refused. */
  updateNativeSound: (slotId: NativeSoundId, data: NativeSoundUpdate) => Promise<NativeSoundConfig>
  /** Goes back to the defaults, and returns every slot. The sounds stay in the library. */
  resetNativeSounds: (slotIds: NativeSoundId | readonly NativeSoundId[] | 'all') => Promise<NativeSoundConfig[]>

  // Packs
  /** Asks for a folder, and creates another one inside with what the Keeper changed in the effects, the voices and copies of the files. */
  exportPack: () => Promise<PackExportResult>
  /** Asks for the manifest of a pack, of version 1 or 2, and links its files. Null if the Keeper gave up. */
  importPack: () => Promise<PackImportResult | null>

  // Psychological effects
  getPsychologicalConfig: () => Promise<PsychologicalConfig>
  /** Returns the bout as it is now. */
  updateBoutEffect: (kind: BoutKind, data: BoutEffectUpdate) => Promise<BoutEffect>
  /** Goes back to the defaults, and empties the pool and the musics of the bout. The files stay. */
  resetPsychological: (poolId: StingerPoolId | 'all') => Promise<PsychologicalConfig>
  /** A file that is already in the pool is returned as it is. */
  addStinger: (poolId: StingerPoolId, assetId: number) => Promise<Stinger>
  updateStinger: (id: number, data: StingerUpdate) => Promise<Stinger>
  removeStinger: (id: number) => Promise<void>
  /** Whatever its type, it repeats until the bout ends. A file that the bout already has is returned as it is. */
  addBoutTrack: (kind: BoutKind, assetId: number) => Promise<BoutTrack>
  updateBoutTrack: (id: number, data: BoutTrackUpdate) => Promise<BoutTrack>
  removeBoutTrack: (id: number) => Promise<void>

  // Voice presets
  /** Only the ones that the Keeper created, oldest first. The native voices are in src/audio/voice-presets.ts. */
  getVoicePresets: () => Promise<CustomVoicePreset[]>
  createVoicePreset: (data: CustomVoiceData) => Promise<CustomVoicePreset>
  /** Omitted fields keep their value. */
  updateVoicePreset: (id: number, data: Partial<CustomVoiceData>) => Promise<CustomVoicePreset>
  deleteVoicePreset: (id: number) => Promise<void>
  /** Asks where to save the voice, as JSON. Returns the path, or null if the Keeper gave up. */
  exportVoicePreset: (id: number) => Promise<string | null>
  /** Asks for the file of a voice, and always creates a new one. */
  importVoicePreset: () => Promise<VoiceImportResult>

  // Virtual tabletop. The token never comes to the page
  getVttStatus: () => Promise<VttBridgeStatus>
  /** Saves the choice, and opens or closes the socket. A port in use comes in the status. */
  configureVtt: (change: VttBridgeChange) => Promise<VttBridgeStatus>
  /** Puts it in the clipboard, creating it the first time. */
  copyVttToken: () => Promise<void>
  /** Creates another one, puts it in the clipboard, and disconnects whoever used the old one. */
  rotateVttToken: () => Promise<VttBridgeStatus>
  /** Asks for a folder, and writes the module of Foundry VTT inside it. */
  exportVttModule: () => Promise<VttModuleExport>
  /** What the tabletops see. Null while no session is on the screen: their events are refused. */
  publishVttState: (snapshot: VttStateSnapshot | null) => Promise<void>
  /** The investigations that a tabletop may open. */
  publishVttLobby: (lobby: VttLobby) => Promise<void>
  onVttEvent: (listener: (event: VttIncomingEvent) => void) => () => void
  onVttStatus: (listener: (status: VttBridgeStatus) => void) => () => void

  // The bot of Discord. The token goes in, and never comes back
  getDiscordStatus: () => Promise<DiscordStatus>
  /** Null removes it. Another one disconnects the bot. */
  setDiscordToken: (token: string | null) => Promise<DiscordStatus>
  /** This one and the next do not reject because of Discord: what went wrong is in the status. */
  connectDiscordBot: () => Promise<DiscordStatus>
  /** Connects the bot first, if it has to. */
  joinDiscordChannel: (guildId: string, channelId: string) => Promise<DiscordStatus>
  leaveDiscordChannel: () => Promise<DiscordStatus>
  disconnectDiscordBot: () => Promise<DiscordStatus>
  /** Puts it in the clipboard, and returns it. Null while the bot is offline: Discord is who tells its id. */
  copyDiscordInviteUrl: () => Promise<string | null>
  /** One packet of Opus, with 20 ms of the sound of the app. It is dropped when the bot is in no channel. */
  sendDiscordFrame: (frame: Uint8Array) => void
  onDiscordStatus: (listener: (status: DiscordStatus) => void) => () => void

  // Private whispers, over the local network
  getWhisperStatus: () => Promise<WhisperServerStatus>
  /** Opens the room, with a new link for each investigator. Opening the one that is open changes nothing. */
  openWhisperRoom: (investigationId: number) => Promise<WhisperServerStatus>
  /** Every link stops working. */
  closeWhisperRoom: () => Promise<WhisperServerStatus>
  /** One of the addresses of the status, for the links. */
  chooseWhisperAddress: (address: string) => Promise<WhisperServerStatus>
  setWhisperRouting: (investigatorId: number, mode: WhisperRouting) => Promise<WhisperServerStatus>
  /** The old link stops working, and its phones are disconnected. */
  renewWhisperSeat: (investigatorId: number) => Promise<WhisperServerStatus>
  /** Puts it in the clipboard. */
  copyWhisperLink: (investigatorId: number) => Promise<void>
  /** Resolves once a phone confirms, or right after nobody did. Then nothing is heard there. */
  sendWhisper: (investigatorId: number, cue: WhisperCue) => Promise<WhisperReceipt>
  /** Without a cue, everything that this investigator hears. */
  stopWhisper: (investigatorId: number, cueId?: string) => Promise<void>
  /** What the phones show. They get it at once, and again when they come back. */
  publishWhisperSheets: (sheets: PhoneSheet[]) => Promise<void>
  /** Writes in the page of the investigator, in the place of the letter from before. Resolves to false while no phone shows it. */
  sendWhisperLetter: (investigatorId: number, text: string) => Promise<boolean>
  /** Something that a player did. Each one waits for an answer. */
  onWhisperAct: (listener: (message: PhoneActMessage) => void) => () => void
  answerWhisperAct: (investigatorId: number, actId: string, isAccepted: boolean) => Promise<void>
  onWhisperStatus: (listener: (status: WhisperServerStatus) => void) => () => void
  /** A confirmed cue that the phone stopped playing before its end. */
  onWhisperLost: (listener: (loss: WhisperLoss) => void) => () => void

  // Playlists
  createPlaylist: (data: PlaylistInput) => Promise<Playlist>
  getPlaylists: (investigationId: number) => Promise<Playlist[]>
  updatePlaylist: (id: number, data: PlaylistUpdate) => Promise<void>
  deletePlaylist: (id: number) => Promise<void>
  /** `itemIds` must have every item of the playlist, once, in the new order. */
  reorderPlaylist: (id: number, itemIds: number[]) => Promise<void>
  /** The playlists themselves: `playlistIds` must have every one of the investigation, once. */
  reorderPlaylists: (investigationId: number, playlistIds: number[]) => Promise<void>
  setPlaylistInLive: (id: number, isShown: boolean) => Promise<void>
  /** With its tracks. */
  duplicatePlaylist: (id: number) => Promise<Playlist>
  addPlaylistItem: (data: PlaylistItemInput) => Promise<PlaylistItem>
  removePlaylistItem: (itemId: number) => Promise<void>

  // Scenes
  getScenes: (investigationId: number) => Promise<Scene[]>
  createScene: (data: SceneInput) => Promise<Scene>
  /** Replaces every step, layer and sting. Returns the scene as it is now. */
  updateScene: (id: number, data: SceneData) => Promise<Scene>
  /** `sceneIds` must have every scene of the investigation, once. The first ones in Ao Vivo have the keys. */
  reorderScenes: (investigationId: number, sceneIds: number[]) => Promise<void>
  setSceneInLive: (id: number, isShown: boolean) => Promise<void>
  duplicateScene: (id: number) => Promise<Scene>
  deleteScene: (id: number) => Promise<void>

  // Global shortcuts
  /** Holds the keys of this mode in the whole system, in the place of the ones held before; `off` gives them back. Returns the ones that another program has. */
  claimGlobalShortcuts: (mode: GlobalShortcutMode) => Promise<GlobalShortcutId[]>
  onGlobalShortcut: (listener: (id: GlobalShortcutId) => void) => () => void

  // Files
  getPathForFile: (file: File) => string

  // Audio
  /** Downloads with the yt-dlp of the computer, without importing. The image of the page goes beside the file. */
  downloadAudio: (uri: string) => Promise<DownloadResult>
  /** The download answers `canceled`. Without one, nothing happens. */
  cancelDownload: () => Promise<void>

  /** If the music of the menu came with this copy of the app: it is not in the repository. Its URL is MENU_MUSIC_URL. */
  hasMenuMusic: () => Promise<boolean>

  // App
  getVersionInfo: () => Promise<AppVersionInfo>
  getUpdateState: () => Promise<UpdateState>
  onUpdateState: (listener: (state: UpdateState) => void) => () => void
  /** Never rejects for the network: without an answer it is `offline_or_unavailable`. */
  checkUpdates: () => Promise<UpdateState>
  /** Ends when it is `ready`, or `available` again with `hasFailed`. */
  downloadUpdate: () => Promise<void>
  /** Closes the window as its own button does, installs, and opens the app again. */
  installUpdate: () => Promise<void>
  /** In the browser. Rejects for what is not in external-links.ts. */
  openExternalUrl: (url: string) => Promise<void>

  // Lifecycle
  /** Closes the window as its own button does: what is not saved is saved first. */
  quitApp: () => Promise<void>
  /** Runs `save` before the window closes. False means that something was not saved. */
  onBeforeClose: (save: () => Promise<boolean>) => () => void

  // Session
  /** While it is true, the system neither turns off the screen nor sleeps. A page that reloads has to ask again. */
  keepAwake: (isWanted: boolean) => Promise<void>

  // Session Log
  logEvent: (batch: SessionLogInput[]) => Promise<void>
  getSessionLog: (investigationId: number) => Promise<SessionLog[]>
  /** Asks where to save the timeline. Returns the path, or null if the Keeper gave up. */
  exportSession: (investigationId: number, format: ExportFormat) => Promise<string | null>
}
