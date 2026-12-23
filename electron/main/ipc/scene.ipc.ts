import { ipcMain } from 'electron'
import { SceneRepo } from '../../services/db/repositories/scene.repo.js'
import { SCENE_MAX_DELAY_MS, SCENE_MAX_STEPS, SCENE_STEP_KINDS } from '../../../src/shared/types/investigation.types.js'
import type { SceneStep } from '../../../src/shared/types/investigation.types.js'
import type { MythosLevel } from '../../../src/shared/types/audio.types.js'
import type { SceneData } from '../../../src/shared/types/ipc.js'
import { asId, asInteger, asOneOf, asRecord, asText } from './validate.js'

function asStep(value: unknown): SceneStep {
  const data = asRecord(value, 'step')
  const delay_ms = asInteger(data.delay_ms, 'delay_ms', 0, SCENE_MAX_DELAY_MS)
  const kind = asOneOf(data.kind, 'kind', SCENE_STEP_KINDS)
  switch (kind) {
    case 'effect':
    case 'loop_start':
    case 'loop_stop':
      return { delay_ms, kind, asset_id: asId(data.asset_id, 'asset_id') }
    case 'level':
      return { delay_ms, kind, level: asInteger(data.level, 'level', 1, 3) as MythosLevel }
    default:
      return { delay_ms, kind }
  }
}

function parseSceneData(data: Record<string, unknown>): SceneData {
  const { steps } = data
  if (!Array.isArray(steps) || steps.length === 0 || steps.length > SCENE_MAX_STEPS) {
    throw new TypeError(`steps must be a list with 1 to ${SCENE_MAX_STEPS} steps`)
  }
  return { name: asText(data.name, 'name'), steps: steps.map(asStep) }
}

export function registerSceneHandlers(): void {
  ipcMain.handle('scene:getByInvestigation', (_event, investigationId: unknown) => {
    return SceneRepo.getByInvestigation(asId(investigationId, 'investigation_id'))
  })

  ipcMain.handle('scene:create', (_event, value: unknown) => {
    const data = asRecord(value, 'scene')
    return SceneRepo.create({
      investigation_id: asId(data.investigation_id, 'investigation_id'),
      ...parseSceneData(data)
    })
  })

  ipcMain.handle('scene:update', (_event, id: unknown, value: unknown) => {
    return SceneRepo.update(asId(id), parseSceneData(asRecord(value, 'scene')))
  })

  ipcMain.handle('scene:delete', (_event, id: unknown) => {
    return SceneRepo.remove(asId(id))
  })
}
