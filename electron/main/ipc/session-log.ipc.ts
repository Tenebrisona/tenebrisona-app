import { writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { app, BrowserWindow, dialog, ipcMain } from 'electron'
import { InvestigationRepo } from '../../services/db/repositories/investigation.repo.js'
import { SessionLogRepo } from '../../services/db/repositories/session-log.repo.js'
import { readTimeline, timelineToJson, timelineToMarkdown } from '../../../src/shared/timeline.js'
import { SESSION_EVENT_TYPES } from '../../../src/shared/types/investigation.types.js'
import type { SessionLog } from '../../../src/shared/types/investigation.types.js'
import { EXPORT_FORMATS } from '../../../src/shared/types/ipc.js'
import type { ExportFormat, SessionLogInput } from '../../../src/shared/types/ipc.js'
import { asId, asOneOf, asRecord, asText } from './validate.js'
import { t } from '../../../src/shared/i18n/index.js'

const MAX_BATCH = 500
const MAX_PAYLOAD_LENGTH = 10_000

const ISO_DATE = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/

/** Returns the time as SQLite writes it, with milliseconds: `YYYY-MM-DD HH:MM:SS.SSS`. */
function asSqliteDate(value: unknown, name: string): string {
  const time = typeof value === 'string' && ISO_DATE.test(value) ? Date.parse(value) : NaN
  // The parser takes February 30 for March 2, so the text has to survive the way back
  if (typeof value !== 'string' || Number.isNaN(time) || new Date(time).toISOString() !== value) {
    throw new TypeError(`${name} must be a UTC date in ISO 8601`)
  }
  return value.slice(0, -1).replace('T', ' ')
}

export function parseSessionLogBatch(value: unknown): SessionLogInput[] {
  if (!Array.isArray(value) || value.length > MAX_BATCH) {
    throw new TypeError(`batch must be a list with up to ${MAX_BATCH} events`)
  }
  return value.map((item) => {
    const data = asRecord(item, 'event')
    return {
      investigation_id: asId(data.investigation_id, 'investigation_id'),
      event_type: asOneOf(data.event_type, 'event_type', SESSION_EVENT_TYPES),
      payload_json: data.payload_json === null ? null : asText(data.payload_json, 'payload_json', MAX_PAYLOAD_LENGTH),
      timestamp: asSqliteDate(data.timestamp, 'timestamp')
    }
  })
}

/** Windows refuses these characters in file names, and a dot or a space at the end. */
function asFileName(title: string): string {
  const name = Array.from(title, (char) => (char < ' ' || '<>:"/\\|?*'.includes(char) ? '-' : char)).join('')
  return name.slice(0, 100).replace(/[. ]+$/, '') || t('timeline.fileFallback')
}

const FILE_TYPES = {
  markdown: { name: 'Markdown', extensions: ['md'] },
  json: { name: 'JSON', extensions: ['json'] }
}

async function exportSession(window: BrowserWindow | null, id: number, format: ExportFormat): Promise<string | null> {
  const investigation = InvestigationRepo.getById(id)
  if (!investigation) throw new Error(`investigation ${id} not found`)
  const fileType = FILE_TYPES[format]
  const options = {
    title: t('timeline.exportTitle'),
    defaultPath: join(app.getPath('documents'), `${t('timeline.fileName', { title: asFileName(investigation.title) })}.${fileType.extensions[0]}`),
    filters: [fileType]
  }
  const { canceled, filePath } = await (window ? dialog.showSaveDialog(window, options) : dialog.showSaveDialog(options))
  if (canceled || !filePath) return null

  const events = readTimeline(SessionLogRepo.getByInvestigation(id) as SessionLog[])
  const content = format === 'json'
    ? timelineToJson(investigation, events, new Date())
    : timelineToMarkdown(investigation.title, events)
  await writeFile(filePath, content, 'utf8')
  return filePath
}

export function registerSessionLogHandlers(): void {
  ipcMain.handle('session:log', (_event, batch: unknown) => {
    return SessionLogRepo.insertBatch(parseSessionLogBatch(batch))
  })

  ipcMain.handle('session:getLog', (_event, investigationId: unknown) => {
    return SessionLogRepo.getByInvestigation(asId(investigationId))
  })

  ipcMain.handle('session:export', (event, investigationId: unknown, format: unknown) => {
    const window = BrowserWindow.fromWebContents(event.sender)
    return exportSession(window, asId(investigationId), asOneOf(format, 'format', EXPORT_FORMATS))
  })
}
