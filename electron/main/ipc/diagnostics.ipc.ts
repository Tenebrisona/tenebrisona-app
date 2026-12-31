import { app, clipboard, ipcMain, shell } from 'electron'
import { mkdir } from 'node:fs/promises'
import { release } from 'node:os'
import { getLocale } from '../../../src/shared/i18n/index.js'
import { getDb } from '../../services/db/connection.js'
import { LATEST_VERSION } from '../../services/db/migrations/index.js'
import { failureLog, logFolder } from '../failure-log.js'

function databaseState(): string {
  try {
    getDb()
    return `open, version ${LATEST_VERSION}`
  } catch (error) {
    return error instanceof Error ? error.message : String(error)
  }
}

/** In English, for whoever reads the reports of every language. */
const describe = (): string => [
  `Tenebrisona ${app.getVersion()} (${app.isPackaged ? 'installed' : 'development'})`,
  `System: ${process.platform} ${release()} ${process.arch}`,
  `Electron ${process.versions.electron}, Chrome ${process.versions.chrome}, Node ${process.versions.node}`,
  `Language: ${getLocale()}`,
  `Database: ${databaseState()}`,
  '',
  failureLog().tail() || 'No failures in the log.'
].join('\n')

export function registerDiagnosticsHandlers(): void {
  ipcMain.handle('diagnostics:copy', () => clipboard.writeText(describe()))
  ipcMain.handle('diagnostics:openFolder', async () => {
    await mkdir(logFolder(), { recursive: true })
    const problem = await shell.openPath(logFolder())
    if (problem) throw new Error(problem)
  })
}
