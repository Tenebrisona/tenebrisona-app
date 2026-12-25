import { getDb } from '../connection.js'

/** All or nothing: a list that is not exactly what the investigation has changes nothing. */
export function reorderRows(table: 'scenes' | 'playlists', investigationId: number, ids: readonly number[]): void {
  const db = getDb()
  db.transaction(() => {
    const current = new Set(db.prepare(`SELECT id FROM ${table} WHERE investigation_id = ?`).pluck().all(investigationId) as number[])
    const isComplete = ids.length === current.size && new Set(ids).size === current.size
    if (!isComplete || !ids.every((id) => current.has(id))) {
      throw new Error(`the new order does not match the ${table} of investigation ${investigationId}`)
    }
    const move = db.prepare(`UPDATE ${table} SET position = ? WHERE id = ?`)
    ids.forEach((id, position) => move.run(position, id))
  })()
}
