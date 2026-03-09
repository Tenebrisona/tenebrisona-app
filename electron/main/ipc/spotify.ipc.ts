import { ipcMain, type BrowserWindow } from 'electron'
import { SpotifyAuthService } from '../../services/spotify-auth.service.js'
import { asText } from './validate.js'

/** Takes a getter because macOS can recreate the window, while handlers register only once. */
export function registerSpotifyHandlers(getWindow: () => BrowserWindow | null): void {
  ipcMain.handle('spotify:login', async () => {
    const window = getWindow()
    if (!window) throw new Error('The main window is closed')
    return SpotifyAuthService.startOAuth(window)
  })

  ipcMain.handle('spotify:search', async (_event, query: unknown) => {
    return SpotifyAuthService.search(asText(query, 'query'))
  })

  SpotifyAuthService.onTokenRefresh((token) => {
    getWindow()?.webContents.send('spotify:token', token)
  })
}
