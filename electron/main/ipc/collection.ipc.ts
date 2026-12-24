import { ipcMain } from 'electron'
import { CollectionRepo } from '../../services/db/repositories/collection.repo.js'
import { InvestigationRepo } from '../../services/db/repositories/investigation.repo.js'
import { COLLECTION_NAME_MAX_LENGTH, MAX_BATCH } from '../../../src/shared/asset-metadata.js'
import type { CollectionInput } from '../../../src/shared/asset-metadata.js'
import { asId, asIds, asRecord, asText } from './validate.js'

const asName = (value: unknown): string => asText(value, 'name', COLLECTION_NAME_MAX_LENGTH)

function asInvestigation(value: unknown): number | null {
  if (value === null) return null
  const id = asId(value, 'investigation_id')
  if (!InvestigationRepo.getById(id)) throw new Error(`investigation ${id} not found`)
  return id
}

export function registerCollectionHandlers(): void {
  ipcMain.handle('collection:list', () => CollectionRepo.getAll())

  ipcMain.handle('collection:create', (_event, value: unknown) => {
    const data = asRecord(value, 'collection')
    return CollectionRepo.create({ name: asName(data.name), investigation_id: asInvestigation(data.investigation_id) })
  })

  ipcMain.handle('collection:update', (_event, id: unknown, value: unknown) => {
    const data = asRecord(value, 'collection')
    const update: Partial<CollectionInput> = {}
    if (data.name !== undefined) update.name = asName(data.name)
    if (data.investigation_id !== undefined) update.investigation_id = asInvestigation(data.investigation_id)
    return CollectionRepo.update(asId(id), update)
  })

  ipcMain.handle('collection:delete', (_event, id: unknown) => CollectionRepo.remove(asId(id)))

  ipcMain.handle('collection:setAssets', (_event, id: unknown, assetIds: unknown) =>
    CollectionRepo.setAssets(asId(id), asIds(assetIds, 'assetIds', MAX_BATCH)))
}
