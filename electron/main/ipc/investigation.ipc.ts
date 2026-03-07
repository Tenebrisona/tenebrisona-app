import { ipcMain } from 'electron'
import { InvestigationRepo } from '../../services/db/repositories/investigation.repo.js'
import { InvestigatorRepo } from '../../services/db/repositories/investigator.repo.js'
import type { InvestigationInput, InvestigatorInput } from '../../../src/shared/types/ipc.js'

export function registerInvestigationHandlers(): void {
  ipcMain.handle('investigation:getAll', () => {
    return InvestigationRepo.getAll()
  })

  ipcMain.handle('investigation:create', (_event, data: InvestigationInput) => {
    return InvestigationRepo.create(data)
  })

  ipcMain.handle('investigation:update', (_event, id: number, data: Partial<InvestigationInput>) => {
    return InvestigationRepo.update(id, data)
  })

  ipcMain.handle('investigation:archive', (_event, id: number) => {
    return InvestigationRepo.archive(id)
  })

  ipcMain.handle('investigator:upsert', (_event, data: InvestigatorInput) => {
    return InvestigatorRepo.upsert(data)
  })

  ipcMain.handle('investigator:getByInvestigation', (_event, investigationId: number) => {
    return InvestigatorRepo.getByInvestigation(investigationId)
  })
}
