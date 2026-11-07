import { BrowserWindow } from 'electron'

/** To every page of the app. */
export function broadcast(channel: string, value: unknown): void {
  for (const window of BrowserWindow.getAllWindows()) window.webContents.send(channel, value)
}
