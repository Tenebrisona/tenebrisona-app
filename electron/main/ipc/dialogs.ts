import { BrowserWindow, dialog } from 'electron'
import type { IpcMainInvokeEvent, OpenDialogOptions, SaveDialogOptions } from 'electron'

/** Asks for one file or folder. Null when the Keeper gives up. */
export async function choosePath(event: IpcMainInvokeEvent, options: OpenDialogOptions): Promise<string | null> {
  const window = BrowserWindow.fromWebContents(event.sender)
  const { canceled, filePaths } = await (window ? dialog.showOpenDialog(window, options) : dialog.showOpenDialog(options))
  return canceled ? null : (filePaths[0] ?? null)
}

/** Asks where to save. Null when the Keeper gives up. */
export async function chooseSavePath(event: IpcMainInvokeEvent, options: SaveDialogOptions): Promise<string | null> {
  const window = BrowserWindow.fromWebContents(event.sender)
  const { canceled, filePath } = await (window ? dialog.showSaveDialog(window, options) : dialog.showSaveDialog(options))
  return canceled || !filePath ? null : filePath
}

/** Windows refuses these characters in file names, and a dot or a space at the end. Empty when nothing is left. */
export function asFileName(title: string): string {
  const name = Array.from(title, (char) => (char < ' ' || '<>:"/\\|?*'.includes(char) ? '-' : char)).slice(0, 100).join('')
  return name.replace(/[. ]+$/, '')
}
