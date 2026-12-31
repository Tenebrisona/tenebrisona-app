import { dialog, ipcMain } from 'electron'
import type { BrowserWindow } from 'electron'
import { t } from '../../../src/shared/i18n/index.js'

/** A page that hung or never loaded cannot answer, and must not block the exit. */
const ANSWER_TIMEOUT_MS = 3000

interface CloseActions {
  next: (() => void) | null
  current: (() => void) | null
}
const closeActions = new WeakMap<BrowserWindow, CloseActions>()

/** Closes as its own button does. If the Keeper gives up on closing, a later close does not run the action. */
export function closeAndThen(window: BrowserWindow, action: () => void): void {
  let actions = closeActions.get(window)
  if (!actions) {
    const created: CloseActions = { next: null, current: null }
    window.on('close', () => {
      created.current = created.next
      created.next = null
    })
    window.once('closed', () => created.current?.())
    closeActions.set(window, created)
    actions = created
  }
  actions.next = action
  window.close()
}

/** destroy() closes without a 'close' event, so an action that the Keeper gave up on has to be dropped by hand. */
function forgetAction(window: BrowserWindow): void {
  const actions = closeActions.get(window)
  if (actions) actions.current = actions.next = null
}

/**
 * Holds the window open until the renderer saves what it still has in memory.
 * Quitting the app closes the window first, so it goes through here too.
 */
export function guardWindowClose(window: BrowserWindow): void {
  let isAsking = false
  let timeout: ReturnType<typeof setTimeout>

  const leave = () => {
    isAsking = false
    clearTimeout(timeout)
    window.destroy()
  }
  const stay = () => {
    isAsking = false
    clearTimeout(timeout)
    forgetAction(window)
  }
  const ask = () => {
    isAsking = true
    timeout = setTimeout(leave, ANSWER_TIMEOUT_MS)
    window.webContents.send('app:beforeClose')
  }

  const onAnswer = async (event: Electron.IpcMainEvent, isSaved: unknown) => {
    if (!isAsking || event.sender !== window.webContents) return
    clearTimeout(timeout)
    if (isSaved === true) return leave()
    const { response } = await dialog.showMessageBox(window, {
      type: 'warning',
      message: t('system.unsavedMessage'),
      detail: t('system.unsavedDetail'),
      buttons: [t('system.unsavedRetry'), t('system.unsavedBack'), t('system.unsavedClose')],
      defaultId: 0,
      cancelId: 1,
      noLink: true
    })
    if (window.isDestroyed()) return
    if (response === 0) ask()
    else if (response === 2) leave()
    else stay()
  }

  ipcMain.on('app:closeReady', onAnswer)
  window.on('close', (event) => {
    event.preventDefault()
    // Nobody is there to save, or to answer
    if (window.webContents.isCrashed()) window.destroy()
    else if (!isAsking) ask()
  })
  // guardPageCrash asks what to do now, and the time to answer must not close the window under its question
  window.webContents.on('render-process-gone', (_event, { reason }) => {
    if (isAsking && reason !== 'clean-exit') stay()
  })
  window.on('closed', () => {
    clearTimeout(timeout)
    ipcMain.off('app:closeReady', onAnswer)
  })
}

/** The page can die alone, as when memory runs out. Without this, the window stays empty and says nothing. */
export function guardPageCrash(window: BrowserWindow): void {
  window.webContents.on('render-process-gone', async (_event, { reason, exitCode }) => {
    if (reason === 'clean-exit' || window.isDestroyed()) return
    console.error(`The page is gone: ${reason} (${exitCode})`)
    const { response } = await dialog.showMessageBox(window, {
      type: 'error',
      message: t('system.goneMessage'),
      detail: t('system.goneDetail'),
      buttons: [t('system.goneReopen'), t('system.goneClose')],
      defaultId: 0,
      cancelId: 0,
      noLink: true
    })
    if (window.isDestroyed()) return
    if (response === 0) window.webContents.reload()
    else window.destroy()
  })
}
