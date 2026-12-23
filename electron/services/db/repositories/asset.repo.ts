import { getDb } from '../connection.js'

export interface AssetRow {
  id: number
  title: string
  file_path: string | null
  spotify_uri: string | null
  type: 'music' | 'ambience' | 'sfx' | 'voice'
  volume: number
  start_ms: number
  end_ms: number | null
  bpm: number | null
  key: string | null
}

export const AssetRepo = {
  getAll(): AssetRow[] {
    return getDb().prepare('SELECT * FROM assets ORDER BY title ASC').all() as AssetRow[]
  },

  getById(id: number): AssetRow | undefined {
    return getDb().prepare('SELECT * FROM assets WHERE id = ?').get(id) as AssetRow | undefined
  },

  create(data: Pick<AssetRow, 'title' | 'type' | 'file_path'>): AssetRow {
    const result = getDb()
      .prepare('INSERT INTO assets (title, type, file_path) VALUES (?, ?, ?)')
      .run(data.title, data.type, data.file_path)
    return AssetRepo.getById(result.lastInsertRowid as number)!
  },

  /** Omitted fields keep their value. Column names never come from the caller. */
  update(id: number, data: Partial<Pick<AssetRow, 'title' | 'type' | 'volume'>>): void {
    getDb()
      .prepare(
        'UPDATE assets SET title = COALESCE(?, title), type = COALESCE(?, type), volume = COALESCE(?, volume) WHERE id = ?'
      )
      .run(data.title ?? null, data.type ?? null, data.volume ?? null, id)
  },

  remove(id: number): void {
    getDb().prepare('DELETE FROM assets WHERE id = ?').run(id)
  }
}
