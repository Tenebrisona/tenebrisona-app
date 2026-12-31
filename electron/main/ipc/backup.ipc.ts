import { app, BrowserWindow, ipcMain, shell } from 'electron'
import { mkdir } from 'node:fs/promises'
import { closeDb, databasePath, getBackups, getDb, isDbOpen } from '../../services/db/connection.js'
import { forgetPreparedRestore, prepareRestore, RestoreRefused } from '../../services/db/restore.js'
import { t } from '../../../src/shared/i18n/index.js'
import type { BackupStatus, RestoreResult } from '../../../src/shared/types/backup.types.js'
import { finishBeforeQuit } from '../quit-tasks.js'
import { choosePath } from './dialogs.js'
import { closeAndThen } from './lifecycle.ipc.js'
import { asText } from './validate.js'

/** For a folder in the network that does not answer. The copy in the folder of the app is already made. */
const MIRROR_MS = 4000

/** Once the database is known to be open. The other folder may be slow, and nobody waits for it. */
export function backUpOnOpen(): void {
  getBackups().makeDaily(getDb(), 'open')
  void getBackups().syncMirror()
}

/** The last thing that the database does. */
export function backUpAndClose(): void {
  // The app can close without ever opening it
  if (isDbOpen()) getBackups().makeDaily(getDb(), 'close')
  closeDb()
}

/** Before something that cannot be undone. Throws when there is no copy: then it must not be done. */
export function backUpBeforeDeleting(): void {
  getBackups().make(getDb(), 'delete')
  void getBackups().syncMirror()
}

/** The portable copy and the AppImage run from a temporary folder, and what has to open again is the file of the Keeper. */
function openAgain(): void {
  const execPath = process.env.PORTABLE_EXECUTABLE_FILE ?? process.env.APPIMAGE
  app.relaunch(execPath ? { execPath } : undefined)
  // On macOS the app stays open without a window
  app.quit()
}

export function registerBackupHandlers(): void {
  forgetPreparedRestore(databasePath())

  finishBeforeQuit(() => (getBackups().hasMirror() ? getBackups().syncMirror() : null), MIRROR_MS)

  ipcMain.handle('backup:getStatus', (): BackupStatus => getBackups().status())

  ipcMain.handle('backup:create', async (): Promise<BackupStatus> => {
    getBackups().make(getDb(), 'manual')
    await getBackups().syncMirror()
    return getBackups().status()
  })

  ipcMain.handle('backup:chooseMirror', async (event): Promise<BackupStatus | null> => {
    const parent = await choosePath(event, { title: t('backup.chooseFolder'), properties: ['openDirectory', 'createDirectory'] })
    if (parent === null) return null
    await getBackups().setMirror(parent)
    return getBackups().status()
  })

  ipcMain.handle('backup:removeMirror', async (): Promise<BackupStatus> => {
    await getBackups().setMirror(null)
    return getBackups().status()
  })

  ipcMain.handle('backup:openFolder', async () => {
    const { folder } = getBackups()
    await mkdir(folder, { recursive: true })
    const problem = await shell.openPath(folder)
    if (problem) throw new Error(problem)
  })

  ipcMain.handle('backup:restore', async (event, name: unknown): Promise<RestoreResult> => {
    const source = name === null
      ? await choosePath(event, {
        title: t('backup.chooseFile'), properties: ['openFile'], filters: [{ name: t('backup.fileFilter'), extensions: ['db', 'bak'] }]
      })
      : getBackups().find(asText(name, 'name', 100))
    if (source === null) {
      if (name === null) return { status: 'canceled' }
      return { status: 'refused', message: t('backup.gone') }
    }
    const window = BrowserWindow.fromWebContents(event.sender)
    if (!window) return { status: 'canceled' }
    try {
      const restoreOnOpen = prepareRestore(databasePath(), source)
      // Closing saves first, and the Keeper may give up. Only without a window is there no way back
      closeAndThen(window, () => {
        restoreOnOpen()
        openAgain()
      })
      return { status: 'restarting' }
    } catch (error) {
      console.error('Could not restore a backup', error)
      return { status: 'refused', message: t(error instanceof RestoreRefused ? `backup.${error.reason}` : 'backup.notRestored') }
    }
  })
}
