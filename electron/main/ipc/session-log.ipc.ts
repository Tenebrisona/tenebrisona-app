import { ipcMain } from 'electron'
import { SessionLogRepo } from '../../services/db/repositories/session-log.repo.js'
import { SESSION_EVENT_TYPES } from '../../../src/shared/types/investigation.types.js'
import type { SessionLogInput } from '../../../src/shared/types/ipc.js'
import { asId, asOneOf, asRecord, asText } from './validate.js'

const MAX_BATCH = 500
const MAX_PAYLOAD_LENGTH = 10_000

export function parseSessionLogBatch(value: unknown): SessionLogInput[] {
  if (!Array.isArray(value) || value.length > MAX_BATCH) {
    throw new TypeError(`batch must be a list with up to ${MAX_BATCH} events`)
  }
  return value.map((item) => {
    const data = asRecord(item, 'event')
    return {
      investigation_id: asId(data.investigation_id, 'investigation_id'),
      event_type: asOneOf(data.event_type, 'event_type', SESSION_EVENT_TYPES),
      payload_json: data.payload_json === null ? null : asText(data.payload_json, 'payload_json', MAX_PAYLOAD_LENGTH)
    }
  })
}

export function registerSessionLogHandlers(): void {
  ipcMain.handle('session:log', (_event, batch: unknown) => {
    return SessionLogRepo.insertBatch(parseSessionLogBatch(batch))
  })

  ipcMain.handle('session:getLog', (_event, investigationId: unknown) => {
    return SessionLogRepo.getByInvestigation(asId(investigationId))
  })
}
