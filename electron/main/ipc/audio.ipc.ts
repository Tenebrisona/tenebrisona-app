import { ipcMain } from 'electron'
import { DownloaderService } from '../../services/downloader.service.js'
import { findMenuMusic } from '../../services/menu-music.js'
import { asText } from './validate.js'

export function registerAudioHandlers(): void {
  ipcMain.handle('audio:download', async (_event, uri: unknown) => {
    return DownloaderService.download(asText(uri, 'uri', 2_000))
  })

  ipcMain.handle('audio:hasMenuMusic', () => findMenuMusic() !== null)
}
