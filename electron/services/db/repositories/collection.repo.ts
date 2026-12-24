import { getDb } from '../connection.js'
import type { Collection, CollectionInput } from '../../../../src/shared/asset-metadata.js'

type CollectionRow = Omit<Collection, 'asset_ids'> & { asset_ids: string }

const SELECT_COLLECTION = `
  SELECT c.*, (SELECT json_group_array(ca.asset_id ORDER BY ca.asset_id) FROM collection_assets ca WHERE ca.collection_id = c.id) AS asset_ids
  FROM collections c`

const toCollection = (row: CollectionRow): Collection => ({ ...row, asset_ids: JSON.parse(row.asset_ids) as number[] })

export const CollectionRepo = {
  /** Oldest first. */
  getAll(): Collection[] {
    return (getDb().prepare(`${SELECT_COLLECTION} ORDER BY c.id`).all() as CollectionRow[]).map(toCollection)
  },

  get(id: number): Collection {
    const row = getDb().prepare(`${SELECT_COLLECTION} WHERE c.id = ?`).get(id) as CollectionRow | undefined
    if (!row) throw new Error(`collection ${id} not found`)
    return toCollection(row)
  },

  create({ name, investigation_id }: CollectionInput): Collection {
    const { lastInsertRowid } = getDb()
      .prepare('INSERT INTO collections (name, investigation_id) VALUES (?, ?)').run(name, investigation_id)
    return CollectionRepo.get(lastInsertRowid as number)
  },

  /** Omitted fields keep their value. */
  update(id: number, data: Partial<CollectionInput>): Collection {
    const next = { ...CollectionRepo.get(id), ...data }
    getDb().prepare('UPDATE collections SET name = ?, investigation_id = ? WHERE id = ?').run(next.name, next.investigation_id, id)
    return CollectionRepo.get(id)
  },

  /** The sounds stay in the library. */
  remove(id: number): void {
    const { changes } = getDb().prepare('DELETE FROM collections WHERE id = ?').run(id)
    if (changes === 0) throw new Error(`collection ${id} not found`)
  },

  /** Replaces the whole list. All or nothing. */
  setAssets(id: number, assetIds: readonly number[]): Collection {
    const db = getDb()
    return db.transaction(() => {
      CollectionRepo.get(id)
      db.prepare('DELETE FROM collection_assets WHERE collection_id = ?').run(id)
      CollectionRepo.addAssets(id, assetIds)
      return CollectionRepo.get(id)
    })()
  },

  /** What is already there stays. */
  addAssets(id: number, assetIds: readonly number[]): void {
    const insert = getDb().prepare('INSERT OR IGNORE INTO collection_assets (collection_id, asset_id) VALUES (?, ?)')
    for (const assetId of assetIds) insert.run(id, assetId)
  },

  removeAssets(id: number, assetIds: readonly number[]): void {
    const remove = getDb().prepare('DELETE FROM collection_assets WHERE collection_id = ? AND asset_id = ?')
    for (const assetId of assetIds) remove.run(id, assetId)
  }
}
