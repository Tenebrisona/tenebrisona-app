import { app, ipcMain, powerSaveBlocker } from 'electron'
import type { WebContents } from 'electron'
import { asBoolean } from './validate.js'

/** While Ao Vivo is on, the system neither turns off the screen nor sleeps: the Keeper can spend an hour without touching the computer. */
export function registerKeepAwakeHandlers(): void {
  let blocker: number | null = null
  const watched = new WeakSet<WebContents>()

  const release = () => {
    if (blocker !== null) powerSaveBlocker.stop(blocker)
    blocker = null
  }

  ipcMain.handle('session:keepAwake', ({ sender }, isWanted: unknown) => {
    if (!asBoolean(isWanted, 'isWanted')) return release()
    blocker ??= powerSaveBlocker.start('prevent-display-sleep')
    if (watched.has(sender)) return
    watched.add(sender)
    // A page that reloads, crashes or closes cannot ask for it
    sender.on('did-start-loading', release)
    sender.on('render-process-gone', release)
    sender.on('destroyed', release)
  })
  app.on('will-quit', release)
}
