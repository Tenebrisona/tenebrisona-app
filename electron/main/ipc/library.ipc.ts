import { ipcMain } from 'electron'
import { AssetRepo } from '../../services/db/repositories/asset.repo.js'
import { PlaylistRepo } from '../../services/db/repositories/playlist.repo.js'
import { resolveAudioFile } from '../../services/audio-file.service.js'
import { ASSET_TYPES } from '../../../src/shared/types/investigation.types.js'
import type { AssetUpdate } from '../../../src/shared/types/ipc.js'
import { asId, asInteger, asNumber, asOneOf, asRecord, asText } from './validate.js'

export function parseAssetUpdate(value: unknown): AssetUpdate {
  const data = asRecord(value, 'asset')
  const update: AssetUpdate = {}
  if (data.title !== undefined) update.title = asText(data.title, 'title')
  if (data.type !== undefined) update.type = asOneOf(data.type, 'type', ASSET_TYPES)
  if (data.volume !== undefined) update.volume = asNumber(data.volume, 'volume', 0, 1)
  return update
}

export function registerLibraryHandlers(): void {
  ipcMain.handle('asset:import', async (_event, value: unknown) => {
    const data = asRecord(value, 'asset')
    return AssetRepo.create({
      title: asText(data.title, 'title'),
      type: asOneOf(data.type, 'type', ASSET_TYPES),
      file_path: await resolveAudioFile(data.file_path)
    })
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
      mode: asOneOf(data.mode, 'mode', ['loop', 'oneshot'])
    })
  })

  ipcMain.handle('playlist:getByInvestigation', (_event, investigationId: unknown) => {
    return PlaylistRepo.getByInvestigation(asId(investigationId))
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
