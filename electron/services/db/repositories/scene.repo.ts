import { getDb } from '../connection.js'
import type { Scene, SceneStep } from '../../../../src/shared/types/investigation.types.js'
import type { SceneData, SceneInput } from '../../../../src/shared/types/ipc.js'

type SceneRow = Omit<Scene, 'steps'>

interface StepRow {
  delay_ms: number
  kind: SceneStep['kind']
  asset_id: number | null
  level: number | null
}

/** The database guarantees that each kind has only its own columns. */
function toStep({ delay_ms, kind, asset_id, level }: StepRow): SceneStep {
  return {
    delay_ms,
    kind,
    ...(asset_id !== null && { asset_id }),
    ...(level !== null && { level })
  } as SceneStep
}

function toScene(row: SceneRow): Scene {
  const steps = getDb()
    .prepare('SELECT delay_ms, kind, asset_id, level FROM scene_steps WHERE scene_id = ? ORDER BY position ASC')
    .all(row.id) as StepRow[]
  return { ...row, steps: steps.map(toStep) }
}

/** Runs inside the transaction of the caller. */
function replaceSteps(sceneId: number, steps: SceneStep[]): void {
  const db = getDb()
  db.prepare('DELETE FROM scene_steps WHERE scene_id = ?').run(sceneId)
  const insert = db.prepare(
    'INSERT INTO scene_steps (scene_id, position, delay_ms, kind, asset_id, level) VALUES (?, ?, ?, ?, ?, ?)'
  )
  steps.forEach((step, position) => {
    const assetId = 'asset_id' in step ? step.asset_id : null
    const level = 'level' in step ? step.level : null
    insert.run(sceneId, position, step.delay_ms, step.kind, assetId, level)
  })
}

function assertFound(changes: number, id: number): void {
  if (changes === 0) throw new Error(`scene ${id} not found`)
}

export const SceneRepo = {
  getByInvestigation(investigationId: number): Scene[] {
    const rows = getDb()
      .prepare('SELECT * FROM scenes WHERE investigation_id = ? ORDER BY id ASC')
      .all(investigationId) as SceneRow[]
    return rows.map(toScene)
  },

  create({ investigation_id, name, steps }: SceneInput): Scene {
    const db = getDb()
    return db.transaction(() => {
      const { lastInsertRowid } = db
        .prepare('INSERT INTO scenes (investigation_id, name) VALUES (?, ?)')
        .run(investigation_id, name)
      const id = lastInsertRowid as number
      replaceSteps(id, steps)
      return toScene({ id, investigation_id, name })
    })()
  },

  update(id: number, { name, steps }: SceneData): void {
    const db = getDb()
    db.transaction(() => {
      assertFound(db.prepare('UPDATE scenes SET name = ? WHERE id = ?').run(name, id).changes, id)
      replaceSteps(id, steps)
    })()
  },

  remove(id: number): void {
    assertFound(getDb().prepare('DELETE FROM scenes WHERE id = ?').run(id).changes, id)
  }
}
