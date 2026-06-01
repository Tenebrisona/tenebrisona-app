import { BrowserWindow, dialog } from 'electron'
import type { IpcMainInvokeEvent, OpenDialogOptions } from 'electron'

/** Asks for one file or folder. Null when the Keeper gives up. */
export async function choosePath(event: IpcMainInvokeEvent, options: OpenDialogOptions): Promise<string | null> {
  const window = BrowserWindow.fromWebContents(event.sender)
  const { canceled, filePaths } = await (window ? dialog.showOpenDialog(window, options) : dialog.showOpenDialog(options))
  return canceled ? null : (filePaths[0] ?? null)
}
