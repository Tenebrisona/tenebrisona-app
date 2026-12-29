import { app, globalShortcut, ipcMain } from 'electron'
import type { WebContents } from 'electron'
import { GLOBAL_SHORTCUT_MODES } from '../../../src/shared/types/settings.types.js'
import { createGlobalShortcuts } from '../../services/global-shortcuts.js'
import { broadcast } from '../broadcast.js'
import { asOneOf } from './validate.js'

export function registerGlobalShortcutHandlers(): void {
  const shortcuts = createGlobalShortcuts(globalShortcut, (id) => broadcast('shortcuts:pressed', id))
  const watched = new WeakSet<WebContents>()

  ipcMain.handle('shortcuts:claim', ({ sender }, mode: unknown) => {
    const refused = shortcuts.claim(asOneOf(mode, 'mode', GLOBAL_SHORTCUT_MODES))
    if (!watched.has(sender)) {
      watched.add(sender)
      // A page that reloads, crashes or closes cannot give the keys back, and other programs need them
      sender.on('did-start-loading', shortcuts.release)
      sender.on('render-process-gone', shortcuts.release)
      sender.on('destroyed', shortcuts.release)
    }
    return refused
  })
  app.on('will-quit', shortcuts.release)
}
