import { getDb } from '../connection.js'
import type { Investigator } from '../../../../src/shared/types/investigation.types.js'
import type { InvestigatorData, InvestigatorInput } from '../../../../src/shared/types/ipc.js'
import type { MindPhase } from '../../../../src/shared/types/sanity.types.js'

interface InvestigatorRow extends Omit<Investigator, 'mind'> {
  mythos: number
  day_start: number
  day_loss: number
  phase_json: string
}

function toInvestigator({ mythos, day_start, day_loss, phase_json, ...row }: InvestigatorRow): Investigator {
  const phase = JSON.parse(phase_json) as MindPhase
  return { ...row, mind: { sanity: row.sanity, mythos, dayStart: day_start, dayLoss: day_loss, phase } }
}

const toColumns = ({ player_name, character_name, status, mind, in_session, external_id, vital, held_rounds }: InvestigatorData) => ({
  player_name,
  character_name,
  status,
  sanity: mind.sanity,
  mythos: mind.mythos,
  day_start: mind.dayStart,
  day_loss: mind.dayLoss,
  phase_json: JSON.stringify(mind.phase),
  in_session: in_session ?? null,
  external_id: external_id ?? null,
  vital: vital ?? null,
  held_rounds: held_rounds ?? null
})

function assertFound(changes: number, id: number): void {
  if (changes === 0) throw new Error(`investigator ${id} not found`)
}

export const InvestigatorRepo = {
  getByInvestigation(investigationId: number): Investigator[] {
    const rows = getDb()
      .prepare('SELECT * FROM investigators WHERE investigation_id = ? ORDER BY id')
      .all(investigationId) as InvestigatorRow[]
    return rows.map(toInvestigator)
  },

  create({ investigation_id, ...data }: InvestigatorInput): Investigator {
    const db = getDb()
    const { lastInsertRowid } = db
      .prepare(
        `INSERT INTO investigators
          (investigation_id, player_name, character_name, status, sanity, mythos, day_start, day_loss, phase_json, in_session, external_id, vital, held_rounds)
        VALUES
          (@investigation_id, @player_name, @character_name, @status, @sanity, @mythos, @day_start, @day_loss, @phase_json, COALESCE(@in_session, 1), @external_id, COALESCE(@vital, 'well'), COALESCE(@held_rounds, 0))`
      )
      .run({ investigation_id, ...toColumns(data) })
    return toInvestigator(
      db.prepare('SELECT * FROM investigators WHERE id = ?').get(lastInsertRowid) as InvestigatorRow
    )
  },

  update(id: number, data: InvestigatorData): void {
    const { changes } = getDb()
      .prepare(
        `UPDATE investigators SET
          player_name = @player_name, character_name = @character_name, status = @status, sanity = @sanity,
          mythos = @mythos, day_start = @day_start, day_loss = @day_loss, phase_json = @phase_json,
          in_session = COALESCE(@in_session, in_session),
          vital = COALESCE(@vital, vital), held_rounds = COALESCE(@held_rounds, held_rounds),
          external_id = CASE WHEN @keeps_external_id = 1 THEN external_id ELSE @external_id END
        WHERE id = @id`
      )
      .run({ id, ...toColumns(data), keeps_external_id: data.external_id === undefined ? 1 : 0 })
    assertFound(changes, id)
  },

  remove(id: number): void {
    assertFound(getDb().prepare('DELETE FROM investigators WHERE id = ?').run(id).changes, id)
  }
}
