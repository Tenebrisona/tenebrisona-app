import { ipcMain } from 'electron'
import { AssetRepo } from '../../services/db/repositories/asset.repo.js'
import { PlaylistRepo } from '../../services/db/repositories/playlist.repo.js'
import { resolveAudioFile } from '../../services/audio-file.service.js'
import { ASSET_TYPES, PLAYLIST_MODES } from '../../../src/shared/types/investigation.types.js'
import type { AssetUpdate, ImportResult } from '../../../src/shared/types/ipc.js'
import type { Trim } from '../../../src/shared/trim.js'
import { isValidTrim, MAX_TRIM_MS } from '../../../src/shared/trim.js'
import { MAX_BPM, MIN_BPM, MUSICAL_KEYS } from '../../../src/shared/harmony.js'
import { MAX_TAGS, normalizeTags, TAG_MAX_LENGTH } from '../../../src/shared/tags.js'
import { asId, asInteger, asNumber, asOneOf, asRecord, asText } from './validate.js'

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

export function parseAssetUpdate(value: unknown): AssetUpdate {
  const data = asRecord(value, 'asset')
  const update: AssetUpdate = {}
  if (data.title !== undefined) update.title = asText(data.title, 'title')
  if (data.type !== undefined) update.type = asOneOf(data.type, 'type', ASSET_TYPES)
  if (data.volume !== undefined) update.volume = asNumber(data.volume, 'volume', 0, 1)
  if (data.tags !== undefined) update.tags = asTags(data.tags)
  if (data.bpm !== undefined) update.bpm = data.bpm === null ? null : asNumber(data.bpm, 'bpm', MIN_BPM, MAX_BPM)
  if (data.key !== undefined) update.key = data.key === null ? null : asOneOf(data.key, 'key', MUSICAL_KEYS)
  if (data.start_ms === undefined && data.end_ms === undefined) return update
  return { ...update, ...asTrim(data) }
}

export function registerLibraryHandlers(): void {
  ipcMain.handle('asset:import', async (_event, value: unknown): Promise<ImportResult> => {
    const data = asRecord(value, 'asset')
    const title = asText(data.title, 'title')
    const type = asOneOf(data.type, 'type', ASSET_TYPES)
    const file_path = await resolveAudioFile(data.file_path)
    // No await from here on, so that two imports of the same file cannot both pass
    const existing = AssetRepo.getByPath(file_path)
    return existing ? { asset: existing, isNew: false } : { asset: AssetRepo.create({ title, type, file_path }), isNew: true }
  })

  ipcMain.handle('asset:getAll', () => {
    return AssetRepo.getAll()
  })

  ipcMain.handle('asset:update', (_event, id: unknown, data: unknown) => {
    return AssetRepo.update(asId(id), parseAssetUpdate(data))
  })

  ipcMain.handle('asset:delete', (_event, id: unknown) => {
    return AssetRepo.remove(asId(id))
  })

  ipcMain.handle('playlist:create', (_event, value: unknown) => {
    const data = asRecord(value, 'playlist')
    return PlaylistRepo.create({
      investigation_id: asId(data.investigation_id, 'investigation_id'),
      name: asText(data.name, 'name'),
      mode: asOneOf(data.mode, 'mode', PLAYLIST_MODES)
    })
  })

  ipcMain.handle('playlist:getByInvestigation', (_event, investigationId: unknown) => {
    return PlaylistRepo.getByInvestigation(asId(investigationId))
  })

  ipcMain.handle('playlist:update', (_event, id: unknown, value: unknown) => {
    const data = asRecord(value, 'playlist')
    return PlaylistRepo.update(asId(id), {
      name: asText(data.name, 'name'),
      mode: asOneOf(data.mode, 'mode', PLAYLIST_MODES)
    })
  })

  ipcMain.handle('playlist:delete', (_event, id: unknown) => {
    return PlaylistRepo.remove(asId(id))
  })

  ipcMain.handle('playlist:reorder', (_event, id: unknown, itemIds: unknown) => {
    if (!Array.isArray(itemIds)) throw new TypeError('itemIds must be a list')
    return PlaylistRepo.reorder(asId(id), itemIds.map((itemId) => asId(itemId, 'itemId')))
  })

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
