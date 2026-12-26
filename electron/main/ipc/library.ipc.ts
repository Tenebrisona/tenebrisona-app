import { ipcMain } from 'electron'
import { releaseCover, retryMissingCovers } from '../../services/cover-art.service.js'
import { deleteSeekIndex, saveSeekIndex } from '../../services/seek-index.service.js'
import { VoicePresetRepo } from '../../services/db/repositories/voice-preset.repo.js'
import { AssetRepo } from '../../services/db/repositories/asset.repo.js'
import { PlaylistRepo } from '../../services/db/repositories/playlist.repo.js'
import { ASSET_TYPES, PLAYLIST_CROSSFADE_MS, PLAYLIST_MODES } from '../../../src/shared/types/investigation.types.js'
import type { AssetBatchPatch, AssetUpdate, PlaylistUpdate } from '../../../src/shared/types/ipc.js'
import type { Trim } from '../../../src/shared/trim.js'
import { isValidTrim, MAX_TRIM_MS } from '../../../src/shared/trim.js'
import { MAX_BPM, MIN_BPM, MUSICAL_KEYS } from '../../../src/shared/harmony.js'
import { MAX_TAGS, normalizeTags, TAG_MAX_LENGTH } from '../../../src/shared/tags.js'
import {
  COLOR_ACCENTS, KEEPER_NOTES_MAX_LENGTH, MAX_BATCH, MEASURE_RANGES, METADATA_CHOICES, METADATA_TEXTS
} from '../../../src/shared/asset-metadata.js'
import type { AssetMeasures, AssetMetadata, Intensity } from '../../../src/shared/asset-metadata.js'
import { ASSET_SOUND_RANGES, FILTER_TYPES, RETRIGGER_MODES } from '../../../src/shared/asset-sound.js'
import type { AssetSound } from '../../../src/shared/asset-sound.js'
import { SPATIAL_PATHS } from '../../../src/shared/spatial.js'
import { MAX_SEEK_INDEX_BYTES } from '../../../src/shared/seek-index.js'
import { asBoolean, asBytes, asFlag, asId, asIds, asInteger, asNumber, asOneOf, asOptionalText, asRecord, asText } from './validate.js'

function asTrim(data: Record<string, unknown>): Trim {
  const trim = {
    start_ms: asInteger(data.start_ms, 'start_ms', 0, MAX_TRIM_MS),
    end_ms: data.end_ms === null ? null : asInteger(data.end_ms, 'end_ms', 0, MAX_TRIM_MS)
  }
  if (!isValidTrim(trim)) throw new TypeError('end_ms must come after start_ms')
  return trim
}

function asTags(value: unknown): string[] {
  if (!Array.isArray(value) || value.length > MAX_TAGS) {
    throw new TypeError(`tags must be a list with up to ${MAX_TAGS} texts`)
  }
  return normalizeTags(value.map((tag) => asText(tag, 'tag', TAG_MAX_LENGTH)))
}

function parseSound(data: Record<string, unknown>): Partial<AssetSound> {
  const sound: Partial<AssetSound> = {}
  for (const id of Object.keys(ASSET_SOUND_RANGES) as (keyof typeof ASSET_SOUND_RANGES)[]) {
    const { min, max } = ASSET_SOUND_RANGES[id]
    if (data[id] !== undefined) sound[id] = (id === 'fade_in_ms' || id === 'fade_out_ms' ? asInteger : asNumber)(data[id], id, min, max)
  }
  if (data.filter_type !== undefined) sound.filter_type = asOneOf(data.filter_type, 'filter_type', FILTER_TYPES)
  if (data.spatial_path !== undefined) sound.spatial_path = asOneOf(data.spatial_path, 'spatial_path', SPATIAL_PATHS)
  if (data.retrigger_mode !== undefined) sound.retrigger_mode = asOneOf(data.retrigger_mode, 'retrigger_mode', RETRIGGER_MODES)
  if (data.duck_ambient !== undefined) sound.duck_ambient = asInteger(data.duck_ambient, 'duck_ambient', 0, 1) as 0 | 1
  return sound
}

function parseMetadata(data: Record<string, unknown>): Partial<AssetMetadata> {
  const metadata: Record<string, unknown> = {}
  const read = (name: keyof AssetMetadata, check: (value: unknown) => unknown, canBeNull = true) => {
    if (data[name] !== undefined) metadata[name] = canBeNull && data[name] === null ? null : check(data[name])
  }
  read('favorite', (value) => asInteger(value, 'favorite', 0, 1), false)
  read('keeper_notes', (value) => asOptionalText(value, 'keeper_notes', KEEPER_NOTES_MAX_LENGTH), false)
  read('color_accent', (value) => asOneOf(value, 'color_accent', COLOR_ACCENTS), false)
  read('intensity', (value) => asInteger(value, 'intensity', 1, 3) as Intensity)
  read('intro_end_ms', (value) => asInteger(value, 'intro_end_ms', 1, MAX_TRIM_MS))
  read('linked_voice_preset_id', (value) => asId(value, 'linked_voice_preset_id'))
  for (const name of Object.keys(METADATA_TEXTS) as (keyof typeof METADATA_TEXTS)[]) {
    read(name, (value) => asOptionalText(value, name, METADATA_TEXTS[name]) || null)
  }
  for (const name of Object.keys(METADATA_CHOICES) as (keyof typeof METADATA_CHOICES)[]) {
    read(name, (value) => asOneOf(value, name, METADATA_CHOICES[name] as readonly string[]))
  }
  return metadata
}

function parseMeasures(data: Record<string, unknown>): Partial<AssetMeasures> {
  const measures: Partial<AssetMeasures> = {}
  for (const name of Object.keys(MEASURE_RANGES) as (keyof AssetMeasures)[]) {
    const { min, max } = MEASURE_RANGES[name]
    if (data[name] === undefined) continue
    measures[name] = data[name] === null ? null : (name === 'duration_ms' ? asInteger : asNumber)(data[name], name, min, max)
  }
  return measures
}

export function parseAssetUpdate(value: unknown): AssetUpdate {
  const data = asRecord(value, 'asset')
  const update: AssetUpdate = { ...parseSound(data), ...parseMetadata(data), ...parseMeasures(data) }
  if (data.title !== undefined) update.title = asText(data.title, 'title')
  if (data.type !== undefined) update.type = asOneOf(data.type, 'type', ASSET_TYPES)
  if (data.volume !== undefined) update.volume = asNumber(data.volume, 'volume', 0, 1)
  if (data.tags !== undefined) update.tags = asTags(data.tags)
  if (data.bpm !== undefined) update.bpm = data.bpm === null ? null : asNumber(data.bpm, 'bpm', MIN_BPM, MAX_BPM)
  if (data.key !== undefined) update.key = data.key === null ? null : asOneOf(data.key, 'key', MUSICAL_KEYS)
  if (data.first_sound_ms !== undefined) {
    update.first_sound_ms = data.first_sound_ms === null ? null : asInteger(data.first_sound_ms, 'first_sound_ms', 0, MAX_TRIM_MS)
  }
  if (data.start_ms === undefined && data.end_ms === undefined) return update
  return { ...update, ...asTrim(data) }
}

const BATCH_FIELDS = ['type', 'era', 'intensity', 'favorite', 'mythos_affinity', 'mood', 'space_kind', 'sfx_category', 'color_accent'] as const satisfies (keyof AssetBatchPatch)[]

export function parseBatchPatch(value: unknown): AssetBatchPatch {
  const data = asRecord(value, 'patch')
  // Only these: the others belong to one sound
  const patch = parseAssetUpdate(Object.fromEntries(BATCH_FIELDS.map((name) => [name, data[name]]))) as AssetBatchPatch
  if (data.add_tags !== undefined) patch.add_tags = asTags(data.add_tags)
  if (data.remove_tags !== undefined) patch.remove_tags = asTags(data.remove_tags)
  if (data.add_to_collection !== undefined) patch.add_to_collection = asId(data.add_to_collection, 'add_to_collection')
  if (data.remove_from_collection !== undefined) patch.remove_from_collection = asId(data.remove_from_collection, 'remove_from_collection')
  return patch
}

function parsePlaylist(data: Record<string, unknown>): PlaylistUpdate {
  return {
    name: asText(data.name, 'name'),
    mode: asOneOf(data.mode, 'mode', PLAYLIST_MODES),
    ...(data.show_in_live !== undefined && { show_in_live: asFlag(data.show_in_live, 'show_in_live') }),
    ...(data.crossfade_ms !== undefined && { crossfade_ms: asInteger(data.crossfade_ms, 'crossfade_ms', PLAYLIST_CROSSFADE_MS.min, PLAYLIST_CROSSFADE_MS.max) })
  }
}

export function registerLibraryHandlers(): void {
  ipcMain.handle('asset:getAll', () => {
    return AssetRepo.getAll()
  })

  ipcMain.handle('asset:update', (_event, id: unknown, data: unknown) => {
    const update = parseAssetUpdate(data)
    // A clear message, instead of the one of the foreign key
    if (update.linked_voice_preset_id) VoicePresetRepo.get(update.linked_voice_preset_id)
    const before = AssetRepo.getById(asId(id))
    AssetRepo.update(asId(id), update)
    // What nobody found with the old words may be there with the new ones
    const isRenamed = (['title', 'artist', 'album'] as const).some((name) => update[name] !== undefined && update[name] !== before?.[name])
    if (isRenamed && before?.cover_source === 'none') retryMissingCovers([before.id])
  })

  ipcMain.handle('asset:getUsage', (_event, id: unknown) => AssetRepo.getUsage(asId(id)))

  ipcMain.handle('asset:getUsedIds', () => AssetRepo.getUsedIds())

  ipcMain.handle('asset:batchUpdate', (_event, ids: unknown, patch: unknown) =>
    AssetRepo.updateMany(asIds(ids, 'ids', MAX_BATCH), parseBatchPatch(patch)))

  ipcMain.handle('asset:batchDelete', (_event, value: unknown) => {
    const ids = asIds(value, 'ids', MAX_BATCH)
    const covers = new Set(ids.map((id) => AssetRepo.getById(id)?.cover_file))
    AssetRepo.removeMany(ids)
    for (const cover of covers) if (cover) void releaseCover(cover)
    for (const id of ids) void deleteSeekIndex(id)
  })

  ipcMain.handle('asset:delete', (_event, id: unknown) => {
    const cover = AssetRepo.getById(asId(id))?.cover_file
    AssetRepo.remove(asId(id))
    if (cover) void releaseCover(cover)
    void deleteSeekIndex(asId(id))
  })

  ipcMain.handle('asset:saveSeekIndex', async (_event, id: unknown, index: unknown) => {
    const bytes = asBytes(index, 'index', MAX_SEEK_INDEX_BYTES)
    const path = AssetRepo.getById(asId(id))?.file_path
    return path ? saveSeekIndex(asId(id), path, bytes) : false
  })

  ipcMain.handle('playlist:create', (_event, value: unknown) => {
    const data = asRecord(value, 'playlist')
    return PlaylistRepo.create({
      investigation_id: asId(data.investigation_id, 'investigation_id'),
      ...parsePlaylist(data)
    })
  })

  ipcMain.handle('playlist:getByInvestigation', (_event, investigationId: unknown) => {
    return PlaylistRepo.getByInvestigation(asId(investigationId))
  })

  ipcMain.handle('playlist:update', (_event, id: unknown, value: unknown) => {
    return PlaylistRepo.update(asId(id), parsePlaylist(asRecord(value, 'playlist')))
  })

  ipcMain.handle('playlist:delete', (_event, id: unknown) => {
    return PlaylistRepo.remove(asId(id))
  })

  ipcMain.handle('playlist:reorder', (_event, id: unknown, itemIds: unknown) => {
    if (!Array.isArray(itemIds)) throw new TypeError('itemIds must be a list')
    return PlaylistRepo.reorder(asId(id), itemIds.map((itemId) => asId(itemId, 'itemId')))
  })

  ipcMain.handle('playlist:reorderAll', (_event, investigationId: unknown, playlistIds: unknown) =>
    PlaylistRepo.reorderAll(asId(investigationId), asIds(playlistIds, 'playlistIds', MAX_BATCH)))

  ipcMain.handle('playlist:setShowInLive', (_event, id: unknown, isShown: unknown) =>
    PlaylistRepo.setShowInLive(asId(id), asBoolean(isShown, 'isShown')))

  ipcMain.handle('playlist:duplicate', (_event, id: unknown) => PlaylistRepo.duplicate(asId(id)))

  ipcMain.handle('playlist:addItem', (_event, value: unknown) => {
    const data = asRecord(value, 'item')
    return PlaylistRepo.addItem({
      playlist_id: asId(data.playlist_id, 'playlist_id'),
      asset_id: asId(data.asset_id, 'asset_id'),
      position: asInteger(data.position, 'position', 0, 100_000)
    })
  })

  ipcMain.handle('playlist:removeItem', (_event, itemId: unknown) => {
    return PlaylistRepo.removeItem(asId(itemId))
  })
}
