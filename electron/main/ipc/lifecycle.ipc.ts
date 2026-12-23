import { dialog, ipcMain } from 'electron'
import type { BrowserWindow } from 'electron'
import { t } from '../../../src/shared/i18n/index.js'

/** A page that hung or never loaded cannot answer, and must not block the exit. */
const ANSWER_TIMEOUT_MS = 3000

/**
 * Holds the window open until the renderer saves what it still has in memory.
 * Quitting the app closes the window first, so it goes through here too.
 */
export function guardWindowClose(window: BrowserWindow): void {
  let isAsking = false
  let timeout: ReturnType<typeof setTimeout>

  const ask = () => {
    isAsking = true
    timeout = setTimeout(() => window.destroy(), ANSWER_TIMEOUT_MS)
    window.webContents.send('app:beforeClose')
  }

  const onAnswer = async (event: Electron.IpcMainEvent, isSaved: unknown) => {
    if (!isAsking || event.sender !== window.webContents) return
    clearTimeout(timeout)
    if (isSaved === true) {
      window.destroy()
      return
    }
    const { response } = await dialog.showMessageBox(window, {
      type: 'warning',
      message: t('system.unsavedMessage'),
      detail: t('system.unsavedDetail'),
      buttons: [t('system.unsavedRetry'), t('system.unsavedBack'), t('system.unsavedClose')],
      defaultId: 0,
      cancelId: 1,
      noLink: true
    })
    if (response === 0) ask()
    else if (response === 2) window.destroy()
    else isAsking = false
  }

  ipcMain.on('app:closeReady', onAnswer)
  window.on('close', (event) => {
    event.preventDefault()
    if (!isAsking) ask()
  })
  window.on('closed', () => {
    clearTimeout(timeout)
    ipcMain.off('app:closeReady', onAnswer)
  })
}
