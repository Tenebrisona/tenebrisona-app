import { app, BrowserWindow, ipcMain } from 'electron'
import {
  beginCoverEdit, changeCoverKey, chooseCover, endCoverEdit, removeCover, retryMissingCovers, searchCovers, setCoverFromBytes, setCoverFromFile, startCoverQueue
} from '../../services/cover-art.service.js'
import { hasCoverKeys } from '../../services/cover-keys.js'
import { requestWithoutRedirect } from '../../services/web-request.js'
import { MAX_IMAGE_BYTES } from '../../services/cover-image.js'
import { MAX_BATCH } from '../../../src/shared/asset-metadata.js'
import { t } from '../../../src/shared/i18n/index.js'
import {
  COVER_KEY_MAX_LENGTH, COVER_KEY_PROVIDERS, COVER_QUERY_MAX_LENGTH, COVER_STYLES, MAX_COVER_PAGE
} from '../../../src/shared/types/ipc.js'
import type { CoverSearchOptions, CoverUploadResult } from '../../../src/shared/types/ipc.js'
import { choosePath } from './dialogs.js'
import { asBoolean, asId, asIds, asInteger, asOneOf, asRecord, asText } from './validate.js'
import { AssetRepo } from '../../services/db/repositories/asset.repo.js'

function asSearchOptions(value: unknown): CoverSearchOptions {
  if (value === undefined) return {}
  const { style, page } = asRecord(value, 'options')
  return {
    ...(style !== undefined && { style: asOneOf(style, 'style', COVER_STYLES) }),
    ...(page !== undefined && { page: asInteger(page, 'page', 1, MAX_COVER_PAGE) })
  }
}

function asBytes(value: unknown): Buffer {
  if (!(value instanceof Uint8Array) || value.length === 0 || value.length > MAX_IMAGE_BYTES) {
    throw new TypeError(`bytes must be an image with up to ${MAX_IMAGE_BYTES} bytes`)
  }
  return Buffer.from(value)
}

export function registerCoverHandlers(): void {
  const stop = startCoverQueue({
    request: requestWithoutRedirect,
    onFound: (found) => {
      for (const window of BrowserWindow.getAllWindows()) window.webContents.send('cover:found', found)
    }
  })
  // The database closes then, and a late answer would open it again
  app.once('will-quit', stop)

  ipcMain.handle('cover:search', (_event, query: unknown, options: unknown) =>
    searchCovers(requestWithoutRedirect, asText(query, 'query', COVER_QUERY_MAX_LENGTH), asSearchOptions(options)))

  ipcMain.handle('cover:choose', (_event, id: unknown, candidateId: unknown) => chooseCover(asId(id), asText(candidateId, 'candidateId', 36)))

  ipcMain.handle('cover:upload', async (event, value: unknown): Promise<CoverUploadResult> => {
    const id = asId(value)
    const asset = AssetRepo.getById(id)
    if (!asset) throw new Error(`asset ${id} not found`)
    const path = await choosePath(event, {
      title: t('system.chooseCover', { title: asset.title }),
      properties: ['openFile'],
      filters: [{ name: t('system.imageFilter'), extensions: ['jpg', 'jpeg', 'png', 'webp'] }]
    })
    if (path === null) return { status: 'canceled' }
    const cover = await setCoverFromFile(id, path).catch((error) => {
      console.error('Could not use an image as a cover', error)
      return null
    })
    return cover ? { status: 'saved', cover } : { status: 'refused', message: t('system.badImage') }
  })

  ipcMain.handle('cover:setFromBytes', async (_event, id: unknown, bytes: unknown): Promise<CoverUploadResult> => {
    const cover = await setCoverFromBytes(asId(id), asBytes(bytes))
    return cover ? { status: 'saved', cover } : { status: 'refused', message: t('system.badImage') }
  })

  ipcMain.handle('cover:retryMissing', (_event, ids: unknown) =>
    retryMissingCovers(ids === undefined ? undefined : asIds(ids, 'assetIds', MAX_BATCH)))

  ipcMain.handle('cover:beginEdit', (_event, id: unknown) => beginCoverEdit(asId(id)))

  ipcMain.handle('cover:endEdit', (_event, id: unknown, keep: unknown) => endCoverEdit(asId(id), asBoolean(keep, 'keep')))

  ipcMain.handle('cover:getKeys', () => hasCoverKeys())

  ipcMain.handle('cover:setKey', (_event, provider: unknown, key: unknown) => {
    changeCoverKey(asOneOf(provider, 'provider', COVER_KEY_PROVIDERS), key === null ? null : asText(key, 'key', COVER_KEY_MAX_LENGTH))
    return hasCoverKeys()
  })

  ipcMain.handle('cover:remove', (_event, id: unknown) => removeCover(asId(id)))
}
