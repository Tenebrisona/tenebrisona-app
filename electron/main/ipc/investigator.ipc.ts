import { ipcMain } from 'electron'
import { InvestigatorRepo } from '../../services/db/repositories/investigator.repo.js'
import { MAX_HELD_ROUNDS, VITAL_STATES } from '../../../src/shared/types/vital.types.js'
import type { InvestigatorData } from '../../../src/shared/types/ipc.js'
import { EXTERNAL_ID_MAX_LENGTH, INVESTIGATOR_STATUSES } from '../../../src/shared/types/investigation.types.js'
import { BOUT_KINDS } from '../../../src/shared/types/sanity.types.js'
import type { Insanity, Mind, MindPhase } from '../../../src/shared/types/sanity.types.js'
import { asFlag, asId, asInteger, asOneOf, asRecord, asText } from './validate.js'
import { syncWhisperSeats } from './whisper.ipc.js'

const PHASES = ['sane', 'int_check', 'bout_due', 'bout', 'latent', 'permanent'] as const
const MAX_SANITY = 99
const MAX_DAY_LOSS = 100_000

function asInsanity(value: unknown): Insanity {
  const data = asRecord(value, 'insanity')
  const type = asOneOf(data.type, 'insanity.type', ['temporary', 'indefinite'])
  return type === 'temporary' ? { type, hours: asInteger(data.hours, 'hours', 1, 10) } : { type }
}

function asPhase(value: unknown): MindPhase {
  const data = asRecord(value, 'phase')
  const name = asOneOf(data.name, 'phase.name', PHASES)
  switch (name) {
    case 'bout_due':
    case 'latent':
      return { name, insanity: asInsanity(data.insanity) }
    case 'bout': {
      const bout = asRecord(data.bout, 'bout')
      return {
        name,
        insanity: asInsanity(data.insanity),
        bout: { kind: asOneOf(bout.kind, 'bout.kind', BOUT_KINDS), rounds: asInteger(bout.rounds, 'rounds', 1, 10) }
      }
    }
    default:
      return { name }
  }
}

function asMind(value: unknown): Mind {
  const data = asRecord(value, 'mind')
  const mythos = asInteger(data.mythos, 'mythos', 0, MAX_SANITY)
  const sanity = asInteger(data.sanity, 'sanity', 0, MAX_SANITY - mythos)
  const phase = asPhase(data.phase)
  if ((sanity === 0) !== (phase.name === 'permanent')) {
    throw new TypeError('sanity 0 and permanent insanity must come together')
  }
  return {
    sanity,
    mythos,
    dayStart: asInteger(data.dayStart, 'dayStart', 0, MAX_SANITY),
    dayLoss: asInteger(data.dayLoss, 'dayLoss', 0, MAX_DAY_LOSS),
    phase
  }
}

export function parseInvestigatorData(value: unknown): InvestigatorData {
  const data = asRecord(value, 'investigator')
  return {
    player_name: asText(data.player_name, 'player_name'),
    character_name: asText(data.character_name, 'character_name'),
    status: asOneOf(data.status, 'status', INVESTIGATOR_STATUSES),
    mind: asMind(data.mind),
    ...(data.in_session !== undefined && { in_session: asFlag(data.in_session, 'in_session') }),
    ...(data.vital !== undefined && { vital: asOneOf(data.vital, 'vital', VITAL_STATES) }),
    ...(data.held_rounds !== undefined && { held_rounds: asInteger(data.held_rounds, 'held_rounds', 0, MAX_HELD_ROUNDS) }),
    ...(data.external_id !== undefined && {
      external_id: data.external_id === null ? null : asText(data.external_id, 'external_id', EXTERNAL_ID_MAX_LENGTH)
    })
  }
}

export function registerInvestigatorHandlers(): void {
  ipcMain.handle('investigator:getByInvestigation', (_event, investigationId: unknown) => {
    return InvestigatorRepo.getByInvestigation(asId(investigationId))
  })

  ipcMain.handle('investigator:create', (_event, value: unknown) => {
    const { investigation_id } = asRecord(value, 'investigator')
    const investigator = InvestigatorRepo.create({
      investigation_id: asId(investigation_id, 'investigation_id'),
      ...parseInvestigatorData(value)
    })
    syncWhisperSeats()
    return investigator
  })

  ipcMain.handle('investigator:update', (_event, id: unknown, data: unknown) => {
    InvestigatorRepo.update(asId(id), parseInvestigatorData(data))
    syncWhisperSeats()
  })

  ipcMain.handle('investigator:delete', (_event, id: unknown) => {
    InvestigatorRepo.remove(asId(id))
    syncWhisperSeats()
  })
}
