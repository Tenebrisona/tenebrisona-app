import { getDb } from '../connection.js'
import { ASSET_SOUND_RANGES } from '../../../../src/shared/asset-sound.js'
import type { AssetSound } from '../../../../src/shared/asset-sound.js'
import type { Asset, AssetCredit, CoverCredit } from '../../../../src/shared/types/investigation.types.js'
import type { AssetCover, AssetUpdate } from '../../../../src/shared/types/ipc.js'

type AssetRow = Omit<Asset, 'tags' | 'credit' | 'cover_credit'> & { tags: string; credit: string | null; cover_credit_json: string | null }

/** Columns of the same name. */
const SOUND_COLUMNS = [
  ...(Object.keys(ASSET_SOUND_RANGES) as (keyof typeof ASSET_SOUND_RANGES)[]), 'filter_type', 'retrigger_mode', 'duck_ambient'
] as const satisfies (keyof AssetSound)[]

const SELECT_ASSET = `
  SELECT a.*, (SELECT json_group_array(t.tag ORDER BY t.id) FROM asset_tags t WHERE t.asset_id = a.id) AS tags,
    (SELECT json_object('pack_name', c.pack_name, 'license', c.license, 'source_url', c.source_url, 'author', c.author)
      FROM asset_credits c WHERE c.asset_id = a.id) AS credit
  FROM assets a`

const toAsset = ({ cover_credit_json, ...row }: AssetRow): Asset => ({
  ...row,
  cover_credit: cover_credit_json === null ? null : (JSON.parse(cover_credit_json) as CoverCredit),
  tags: JSON.parse(row.tags) as string[],
  credit: row.credit === null ? null : (JSON.parse(row.credit) as AssetCredit)
})

/** On Windows, two paths of the same file may differ only in letter case. */
const PATH_COLLATION = process.platform === 'win32' ? 'COLLATE NOCASE' : ''

export const AssetRepo = {
  getAll(): Asset[] {
    return (getDb().prepare(`${SELECT_ASSET} ORDER BY a.title ASC`).all() as AssetRow[]).map(toAsset)
  },

  getById(id: number): Asset | undefined {
    const row = getDb().prepare(`${SELECT_ASSET} WHERE a.id = ?`).get(id) as AssetRow | undefined
    return row && toAsset(row)
  },

  /** The path must already be resolved. `exceptId` leaves one asset out. */
  getByPath(filePath: string, exceptId = 0): Asset | undefined {
    const row = getDb()
      .prepare(`${SELECT_ASSET} WHERE a.file_path = ? ${PATH_COLLATION} AND a.id <> ? LIMIT 1`)
      .get(filePath, exceptId) as AssetRow | undefined
    return row && toAsset(row)
  },

  /** As `getByPath`, without reading the asset: for what asks once for each of thousands of files. */
  isPathTaken(filePath: string, exceptId: number): boolean {
    return getDb()
      .prepare(`SELECT 1 FROM assets WHERE file_path = ? ${PATH_COLLATION} AND id <> ? LIMIT 1`)
      .get(filePath, exceptId) !== undefined
  },

  /** Many changes in one write to the disk. */
  transaction<T>(changes: () => T): T {
    return getDb().transaction(changes)()
  },

  hasFileSize(size: number): boolean {
    return getDb().prepare('SELECT 1 FROM assets WHERE file_size = ? LIMIT 1').get(size) !== undefined
  },

  create(data: Pick<Asset, 'title' | 'type' | 'file_path'> & Partial<Pick<Asset, 'file_size' | 'is_native_only'>>): Asset {
    const result = getDb()
      .prepare('INSERT INTO assets (title, type, file_path, file_size, is_native_only) VALUES (?, ?, ?, ?, ?)')
      .run(data.title, data.type, data.file_path, data.file_size ?? null, data.is_native_only ?? 0)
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
      for (const column of SOUND_COLUMNS) {
        if (data[column] !== undefined) db.prepare(`UPDATE assets SET ${column} = ? WHERE id = ?`).run(data[column], id)
      }
      if (data.tags) {
        db.prepare('DELETE FROM asset_tags WHERE asset_id = ?').run(id)
        const insert = db.prepare('INSERT INTO asset_tags (asset_id, tag) VALUES (?, ?)')
        for (const tag of data.tags) insert.run(id, tag)
      }
    })()
  },

  /** Records what was found at each path; a null size means no file. Skips an asset that changed its path meanwhile. */
  saveFileChecks(checks: { id: number; file_path: string; size: number | null }[]): void {
    const db = getDb()
    const found = db.prepare('UPDATE assets SET missing_flag = 0, file_size = ? WHERE id = ? AND file_path = ?')
    const missing = db.prepare('UPDATE assets SET missing_flag = 1 WHERE id = ? AND file_path = ?')
    db.transaction(() => {
      for (const { id, file_path, size } of checks) {
        if (size === null) missing.run(id, file_path)
        else found.run(size, id, file_path)
      }
    })()
  },

  /** Points the asset to where its file is now. Everything else stays. */
  relink(id: number, filePath: string, size: number): void {
    const { changes } = getDb()
      .prepare('UPDATE assets SET file_path = ?, file_size = ?, missing_flag = 0 WHERE id = ?')
      .run(filePath, size, id)
    if (changes === 0) throw new Error(`asset ${id} not found`)
  },

  /** From a sound of the app to a sound of the library as well. */
  addToLibrary(id: number): void {
    getDb().prepare('UPDATE assets SET is_native_only = 0 WHERE id = ?').run(id)
  },

  setCredit(id: number, { pack_name, license, source_url, author }: AssetCredit): void {
    getDb()
      .prepare('INSERT OR REPLACE INTO asset_credits (asset_id, pack_name, license, source_url, author) VALUES (?, ?, ?, ?, ?)')
      .run(id, pack_name, license, source_url, author)
  },

  /** The sounds of the library whose cover nobody has looked for yet. */
  getWithoutCover(): Pick<Asset, 'id' | 'file_path'>[] {
    return getDb()
      .prepare('SELECT id, file_path FROM assets WHERE cover_source IS NULL AND is_native_only = 0 AND missing_flag = 0 AND file_path IS NOT NULL ORDER BY id')
      .all() as Pick<Asset, 'id' | 'file_path'>[]
  },

  /** False when nothing changed: the sound is gone or, with `onlyIfNew`, the Keeper has already decided its cover. */
  setCover(id: number, { cover_file, cover_source, cover_credit }: AssetCover, { onlyIfNew = false } = {}): boolean {
    const { changes } = getDb()
      .prepare(`UPDATE assets SET cover_file = ?, cover_source = ?, cover_credit_json = ? WHERE id = ?${onlyIfNew ? ' AND cover_source IS NULL' : ''}`)
      .run(cover_file, cover_source, cover_credit && JSON.stringify(cover_credit), id)
    return changes > 0
  },

  isCoverUsed(file: string): boolean {
    return getDb().prepare('SELECT 1 FROM assets WHERE cover_file = ? LIMIT 1').get(file) !== undefined
  },

  remove(id: number): void {
    getDb().prepare('DELETE FROM assets WHERE id = ?').run(id)
  }
}
