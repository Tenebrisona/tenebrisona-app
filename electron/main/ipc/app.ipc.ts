import { app, BrowserWindow, ipcMain, net, shell } from 'electron'
import { readFile } from 'fs/promises'
import { join } from 'path'
import { parseChangelog } from '../../services/changelog.js'
import { checkForUpdate } from '../../services/update-check.js'
import { isAllowedLink } from '../../../src/shared/external-links.js'
import type { AppVersionInfo, ChangelogSection } from '../../../src/shared/types/ipc.js'

async function readChangelog(fileName: string): Promise<ChangelogSection[]> {
  try {
    return parseChangelog(await readFile(join(app.getAppPath(), fileName), 'utf8'))
  } catch (error) {
    console.error(`Could not read ${fileName}`, error)
    return []
  }
}

export function registerAppHandlers(): void {
  ipcMain.handle('app:getVersionInfo', async (): Promise<AppVersionInfo> => ({
    version: app.getVersion(),
    channel: app.isPackaged ? 'release' : 'development',
    electron: process.versions.electron,
    chrome: process.versions.chrome,
    node: process.versions.node,
    platform: process.platform,
    changelog: { 'pt-BR': await readChangelog('CHANGELOG.pt-BR.md'), 'en-US': await readChangelog('CHANGELOG.md') }
  }))

  ipcMain.handle('app:checkUpdates', () => checkForUpdate(app.getVersion(), net.fetch as typeof fetch))

  ipcMain.handle('app:openExternalUrl', async (_event, url: unknown) => {
    if (!isAllowedLink(url)) throw new TypeError('This link is not allowed')
    await shell.openExternal(url)
  })

  // Not app.quit(): closing the window is what saves the session first, in guardWindowClose
  ipcMain.handle('app:quit', (event) => BrowserWindow.fromWebContents(event.sender)?.close())
}
