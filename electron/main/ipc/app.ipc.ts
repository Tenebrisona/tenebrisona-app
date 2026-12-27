import { app, BrowserWindow, ipcMain, net, shell } from 'electron'
import { readFile } from 'fs/promises'
import { join } from 'path'
import { parseChangelog } from '../../services/changelog.js'
import { canInstallUpdates, createAppUpdater } from '../../services/app-updater.js'
import { checkForUpdate } from '../../services/update-check.js'
import { broadcast } from '../broadcast.js'
import { closeAndThen } from './lifecycle.ipc.js'
import { readSettings } from './settings.ipc.js'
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

const updater = createAppUpdater({
  check: () => checkForUpdate(app.getVersion(), net.fetch as typeof fetch),
  canInstall: canInstallUpdates(app.isPackaged, process.platform, process.env),
  // CommonJS, and it reads the files of the installed app as soon as it is touched
  loadUpdater: async () => (await import('electron-updater')).default.autoUpdater,
  onChange: (state) => broadcast('app:updateState', state)
})

/** Once, when the installed app opens, unless the Keeper turned it off. */
export function lookForUpdate(): void {
  if (!app.isPackaged) return
  try {
    if (readSettings().checkUpdatesOnOpen) void updater.check()
  } catch (error) {
    // The database did not open, and the page already explains it
    console.error('[Update]', error)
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

  ipcMain.handle('app:getUpdateState', () => updater.state())
  ipcMain.handle('app:checkUpdates', () => updater.check())
  ipcMain.handle('app:downloadUpdate', () => updater.download())
  ipcMain.handle('app:installUpdate', (event) => {
    const window = BrowserWindow.fromWebContents(event.sender)
    if (!window || updater.state().status !== 'ready') return
    // Closing saves first, and may be refused: the installer only starts once there is no window
    closeAndThen(window, () => updater.installAndReopen())
  })

  ipcMain.handle('app:openExternalUrl', async (_event, url: unknown) => {
    if (!isAllowedLink(url)) throw new TypeError('This link is not allowed')
    await shell.openExternal(url)
  })

  // Not app.quit(): closing the window is what saves the session first, in guardWindowClose
  ipcMain.handle('app:quit', (event) => BrowserWindow.fromWebContents(event.sender)?.close())
}
