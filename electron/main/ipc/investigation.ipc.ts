import { ipcMain } from 'electron'
import { InvestigationRepo } from '../../services/db/repositories/investigation.repo.js'
import { InvestigatorRepo } from '../../services/db/repositories/investigator.repo.js'
import type { InvestigationInput } from '../../../src/shared/types/ipc.js'
import { NOTES_MAX_LENGTH, TITLE_MAX_LENGTH } from '../../../src/shared/types/investigation.types.js'
import { asBoolean, asId, asInteger, asOneOf, asOptionalText, asRecord, asText } from './validate.js'

const INVESTIGATION_TYPES = ['oneshot', 'campaign'] as const

export function parseInvestigationUpdate(value: unknown): Partial<InvestigationInput> {
  const data = asRecord(value, 'investigation')
  const update: Partial<InvestigationInput> = {}
  if (data.title !== undefined) update.title = asText(data.title, 'title', TITLE_MAX_LENGTH)
  if (data.type !== undefined) update.type = asOneOf(data.type, 'type', INVESTIGATION_TYPES)
  if (data.notes !== undefined) update.notes = asOptionalText(data.notes, 'notes', NOTES_MAX_LENGTH)
  return update
}

export function registerInvestigationHandlers(): void {
  ipcMain.handle('investigation:getAll', () => {
    return InvestigationRepo.getAll()
  })

  ipcMain.handle('investigation:create', (_event, value: unknown) => {
    const data = asRecord(value, 'investigation')
    return InvestigationRepo.create({
      title: asText(data.title, 'title', TITLE_MAX_LENGTH),
      type: asOneOf(data.type, 'type', INVESTIGATION_TYPES),
      notes: asOptionalText(data.notes, 'notes', NOTES_MAX_LENGTH)
    })
  })

  ipcMain.handle('investigation:update', (_event, id: unknown, data: unknown) => {
    return InvestigationRepo.update(asId(id), parseInvestigationUpdate(data))
  })

  ipcMain.handle('investigation:setArchived', (_event, id: unknown, archived: unknown) => {
    return InvestigationRepo.setArchived(asId(id), asBoolean(archived, 'archived'))
  })

  ipcMain.handle('investigation:delete', (_event, id: unknown) => {
    return InvestigationRepo.remove(asId(id))
  })

  ipcMain.handle('investigator:upsert', (_event, value: unknown) => {
    const data = asRecord(value, 'investigator')
    return InvestigatorRepo.upsert({
      id: data.id === undefined ? undefined : asId(data.id),
      investigation_id: asId(data.investigation_id, 'investigation_id'),
      player_name: asText(data.player_name, 'player_name'),
      character_name: asText(data.character_name, 'character_name'),
      sanity: asInteger(data.sanity, 'sanity', 0, 100),
      status: asOneOf(data.status, 'status', ['alive', 'dead', 'insane'])
    })
  })

  ipcMain.handle('investigator:getByInvestigation', (_event, investigationId: unknown) => {
    return InvestigatorRepo.getByInvestigation(asId(investigationId))
  })
}
