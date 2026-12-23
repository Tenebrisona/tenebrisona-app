import { getDb } from '../connection.js'
import type { InvestigationSummary } from '../../../../src/shared/types/investigation.types.js'
import type { InvestigationInput } from '../../../../src/shared/types/ipc.js'

const SELECT_SUMMARY = `
  SELECT
    i.*,
    COUNT(p.id) AS investigator_count,
    COUNT(CASE WHEN p.status = 'insane' THEN 1 END) AS insane_count,
    COUNT(CASE WHEN p.status = 'dead' THEN 1 END) AS dead_count,
    ROUND(AVG(CASE WHEN p.status <> 'dead' THEN p.sanity END)) AS average_sanity,
    MIN(CASE WHEN p.status <> 'dead' THEN p.sanity END) AS lowest_sanity,
    (SELECT COUNT(*) FROM playlists l WHERE l.investigation_id = i.id) AS playlist_count,
    (SELECT COUNT(*) FROM scenes c WHERE c.investigation_id = i.id) AS scene_count,
    (SELECT COUNT(*) FROM session_logs s WHERE s.investigation_id = i.id) AS event_count
  FROM investigations i
  LEFT JOIN investigators p ON p.investigation_id = i.id`

function assertFound(changes: number, id: number): void {
  if (changes === 0) throw new Error(`investigation ${id} not found`)
}

export const InvestigationRepo = {
  getAll(): InvestigationSummary[] {
    return getDb()
      .prepare(`${SELECT_SUMMARY} GROUP BY i.id ORDER BY i.created_at DESC, i.id DESC`)
      .all() as InvestigationSummary[]
  },

  getById(id: number): InvestigationSummary | undefined {
    return getDb().prepare(`${SELECT_SUMMARY} WHERE i.id = ? GROUP BY i.id`).get(id) as InvestigationSummary | undefined
  },

  create(data: InvestigationInput): InvestigationSummary {
    const result = getDb()
      .prepare('INSERT INTO investigations (title, type, notes) VALUES (?, ?, ?)')
      .run(data.title, data.type, data.notes)
    return InvestigationRepo.getById(result.lastInsertRowid as number)!
  },

  /** Omitted fields keep their value. Column names never come from the caller. */
  update(id: number, data: Partial<InvestigationInput>): void {
    const { changes } = getDb()
      .prepare(
        'UPDATE investigations SET title = COALESCE(?, title), type = COALESCE(?, type), notes = COALESCE(?, notes) WHERE id = ?'
      )
      .run(data.title ?? null, data.type ?? null, data.notes ?? null, id)
    assertFound(changes, id)
  },

  setArchived(id: number, archived: boolean): void {
    const { changes } = getDb().prepare('UPDATE investigations SET archived = ? WHERE id = ?').run(archived ? 1 : 0, id)
    assertFound(changes, id)
  },

  /** Investigators, playlists and session logs go with it (ON DELETE CASCADE). */
  remove(id: number): void {
    const { changes } = getDb().prepare('DELETE FROM investigations WHERE id = ?').run(id)
    assertFound(changes, id)
  }
}
