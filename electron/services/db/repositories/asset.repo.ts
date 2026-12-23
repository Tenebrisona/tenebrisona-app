import { getDb } from '../connection.js'
import type { Asset } from '../../../../src/shared/types/investigation.types.js'
import type { AssetUpdate } from '../../../../src/shared/types/ipc.js'

type AssetRow = Omit<Asset, 'tags'> & { tags: string }

const SELECT_ASSET = `
  SELECT a.*, (SELECT json_group_array(t.tag ORDER BY t.id) FROM asset_tags t WHERE t.asset_id = a.id) AS tags
  FROM assets a`

const toAsset = (row: AssetRow): Asset => ({ ...row, tags: JSON.parse(row.tags) as string[] })

export const AssetRepo = {
  getAll(): Asset[] {
    return (getDb().prepare(`${SELECT_ASSET} ORDER BY a.title ASC`).all() as AssetRow[]).map(toAsset)
  },

  getById(id: number): Asset | undefined {
    const row = getDb().prepare(`${SELECT_ASSET} WHERE a.id = ?`).get(id) as AssetRow | undefined
    return row && toAsset(row)
  },

  /** The path must already be resolved. On Windows, it may differ only in letter case. */
  getByPath(filePath: string): Asset | undefined {
    const collation = process.platform === 'win32' ? 'COLLATE NOCASE' : ''
    const row = getDb().prepare(`${SELECT_ASSET} WHERE a.file_path = ? ${collation} LIMIT 1`).get(filePath) as
      | AssetRow
      | undefined
    return row && toAsset(row)
  },

  create(data: Pick<Asset, 'title' | 'type' | 'file_path'>): Asset {
    const result = getDb()
      .prepare('INSERT INTO assets (title, type, file_path) VALUES (?, ?, ?)')
      .run(data.title, data.type, data.file_path)
    return AssetRepo.getById(result.lastInsertRowid as number)!
  },

  /** Omitted fields keep their value. Column names never come from the caller. */
  update(id: number, data: AssetUpdate): void {
    const db = getDb()
    db.transaction(() => {
      const { changes } = db
        .prepare(
          'UPDATE assets SET title = COALESCE(?, title), type = COALESCE(?, type), volume = COALESCE(?, volume) WHERE id = ?'
        )
        .run(data.title ?? null, data.type ?? null, data.volume ?? null, id)
      if (changes === 0) throw new Error(`asset ${id} not found`)

      if (data.start_ms !== undefined) {
        db.prepare('UPDATE assets SET start_ms = ?, end_ms = ? WHERE id = ?').run(data.start_ms, data.end_ms, id)
      }
      if (data.bpm !== undefined) db.prepare('UPDATE assets SET bpm = ? WHERE id = ?').run(data.bpm, id)
      if (data.key !== undefined) db.prepare('UPDATE assets SET key = ? WHERE id = ?').run(data.key, id)
      if (data.tags) {
        db.prepare('DELETE FROM asset_tags WHERE asset_id = ?').run(id)
        const insert = db.prepare('INSERT INTO asset_tags (asset_id, tag) VALUES (?, ?)')
        for (const tag of data.tags) insert.run(id, tag)
      }
    })()
  },

  remove(id: number): void {
    getDb().prepare('DELETE FROM assets WHERE id = ?').run(id)
  }
}
