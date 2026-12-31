import { app } from 'electron'
import type { WebContents } from 'electron'
import { join } from 'node:path'
import { createLogFile } from '../services/log-file.js'
import type { LogFile } from '../services/log-file.js'

let file: LogFile | null = null
/** Not before the folder of the data is chosen, in main/index.ts. */
export const logFolder = (): string => join(app.getPath('userData'), 'logs')
export const failureLog = (): LogFile => (file ??= createLogFile(logFolder()))

/** From here on, what goes to the console as an error or as a warning also goes to the file. */
export function keepFailures(): void {
  for (const level of ['error', 'warn'] as const) {
    const print = console[level].bind(console)
    console[level] = (...parts: unknown[]) => {
      print(...parts)
      failureLog().add('main', ...parts)
    }
  }
  // Only watches: Electron still shows its own window
  process.on('uncaughtExceptionMonitor', (error, origin) => failureLog().add('main', origin, error))
}

/** What the page says as an error, with the ones that nobody caught. */
export function keepPageFailures(page: WebContents): void {
  page.on('console-message', ({ level, message, sourceId, lineNumber }) => {
    if (level === 'error') failureLog().add('page', '%s (%s:%d)', message, sourceId, lineNumber)
  })
}
