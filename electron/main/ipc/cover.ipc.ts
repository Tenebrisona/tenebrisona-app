import { app, BrowserWindow, ipcMain, net } from 'electron'
import { chooseCover, removeCover, searchCovers, startCoverQueue, setCoverFromFile } from '../../services/cover-art.service.js'
import { t } from '../../../src/shared/i18n/index.js'
import { COVER_QUERY_MAX_LENGTH } from '../../../src/shared/types/ipc.js'
import type { CoverUploadResult } from '../../../src/shared/types/ipc.js'
import { choosePath } from './dialogs.js'
import { asId, asText } from './validate.js'
import { AssetRepo } from '../../services/db/repositories/asset.repo.js'

const request = ((url: string, options: RequestInit) => net.fetch(url, options)) as typeof fetch

export function registerCoverHandlers(): void {
  const stop = startCoverQueue({
    request,
    onFound: (found) => {
      for (const window of BrowserWindow.getAllWindows()) window.webContents.send('cover:found', found)
    }
  })
  // The database closes then, and a late answer would open it again
  app.once('will-quit', stop)

  ipcMain.handle('cover:search', (_event, query: unknown) => searchCovers(request, asText(query, 'query', COVER_QUERY_MAX_LENGTH)))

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

  ipcMain.handle('cover:remove', (_event, id: unknown) => removeCover(asId(id)))
}
