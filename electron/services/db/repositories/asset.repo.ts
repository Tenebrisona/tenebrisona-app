import { getDb } from '../connection.js'
import { DEFAULT_ASSET_METADATA, MEASURE_RANGES } from '../../../../src/shared/asset-metadata.js'
import type { AssetMeasures, AssetMetadata } from '../../../../src/shared/asset-metadata.js'
import { ASSET_SOUND_RANGES } from '../../../../src/shared/asset-sound.js'
import type { AssetSound } from '../../../../src/shared/asset-sound.js'
import type { Asset, AssetCredit, CoverCredit } from '../../../../src/shared/types/investigation.types.js'
import type { AssetBatchPatch, AssetCover, AssetUpdate, AssetUsage } from '../../../../src/shared/types/ipc.js'
import { normalizeTags, MAX_TAGS, tagKey } from '../../../../src/shared/tags.js'
import { isNativeSoundId } from '../../../../src/shared/native-sounds.js'
import { STINGER_POOL_IDS } from '../../../../src/shared/psychological.js'
import { BOUT_KINDS } from '../../../../src/shared/types/sanity.types.js'
import { CollectionRepo } from './collection.repo.js'

type AssetRow = Omit<Asset, 'tags' | 'credit' | 'cover_credit'> & { tags: string; credit: string | null; cover_credit_json: string | null }

/** Columns of the same name. */
const SOUND_COLUMNS = [
  ...(Object.keys(ASSET_SOUND_RANGES) as (keyof typeof ASSET_SOUND_RANGES)[]), 'filter_type', 'retrigger_mode', 'duck_ambient', 'spatial_path'
] as const satisfies (keyof AssetSound)[]
/** Every other column that is saved as it comes. */
const PLAIN_COLUMNS = [
  'bpm', 'key', 'first_sound_ms', ...SOUND_COLUMNS, ...(Object.keys(DEFAULT_ASSET_METADATA) as (keyof AssetMetadata)[]),
  ...(Object.keys(MEASURE_RANGES) as (keyof AssetMeasures)[])
] as const satisfies (keyof AssetUpdate)[]

/** What keeps a sound in use, one row for each place. The unknown slots and pools are of another version of the app. */
const USED_IDS = `
  SELECT asset_id FROM playlist_items
  UNION SELECT asset_id FROM scene_steps WHERE asset_id IS NOT NULL
  UNION SELECT asset_id FROM scene_ambience_layers
  UNION SELECT asset_id FROM scene_stings
  UNION SELECT asset_id FROM scene_music_stems
  UNION SELECT music_asset_id FROM scenes WHERE music_asset_id IS NOT NULL
  UNION SELECT asset_id FROM investigation_soundboard
  UNION SELECT chase_music_asset_id FROM investigations WHERE chase_music_asset_id IS NOT NULL
  UNION SELECT custom_asset_id FROM native_sound_configs WHERE custom_asset_id IS NOT NULL AND mode = 'custom'
  UNION SELECT asset_id FROM psychological_stingers
  UNION SELECT asset_id FROM bout_music`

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

  create(data: Pick<Asset, 'title' | 'type' | 'file_path'> & Partial<Pick<Asset, 'file_size' | 'is_native_only' | 'original_filename'>>): Asset {
    const result = getDb()
      .prepare(`INSERT INTO assets (title, type, file_path, file_size, is_native_only, original_filename, created_at)
        VALUES (?, ?, ?, ?, ?, ?, datetime('now'))`)
      .run(data.title, data.type, data.file_path, data.file_size ?? null, data.is_native_only ?? 0, data.original_filename ?? null)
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
        // The levels were the ones of the old cut
        db.prepare('UPDATE assets SET start_ms = ?, end_ms = ?, measured_lufs = NULL, peak_db = NULL WHERE id = ?').run(data.start_ms, data.end_ms, id)
      }
      for (const column of PLAIN_COLUMNS) {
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

  /** Forgets that nobody found a cover, so that it is looked for again. A cover that the Keeper removed stays removed. */
  clearMissingCovers(ids?: readonly number[]): number[] {
    const db = getDb()
    return db.transaction(() => {
      const found = db.prepare("SELECT id FROM assets WHERE cover_file IS NULL AND (cover_source IS NULL OR cover_source = 'none') AND is_native_only = 0 AND missing_flag = 0 AND file_path IS NOT NULL ORDER BY id").pluck().all() as number[]
      const wanted = ids ? new Set(ids) : null
      const cleared = found.filter((id) => !wanted || wanted.has(id))
      const clear = db.prepare('UPDATE assets SET cover_source = NULL WHERE id = ?')
      for (const id of cleared) clear.run(id)
      return cleared
    })()
  },

  isCoverUsed(file: string): boolean {
    return getDb().prepare('SELECT 1 FROM assets WHERE cover_file = ? LIMIT 1').get(file) !== undefined
  },

  /** One change to many sounds: all of them, or none. Returns them as they are now. */
  updateMany(ids: readonly number[], { add_tags = [], remove_tags = [], add_to_collection, remove_from_collection, ...update }: AssetBatchPatch): Asset[] {
    return getDb().transaction(() => {
      const removed = new Set(remove_tags.map(tagKey))
      for (const id of ids) {
        const asset = AssetRepo.getById(id)
        if (!asset) throw new Error(`asset ${id} not found`)
        if (add_tags.length === 0 && removed.size === 0) {
          AssetRepo.update(id, update)
          continue
        }
        const tags = normalizeTags([...asset.tags.filter((tag) => !removed.has(tagKey(tag))), ...add_tags])
        if (tags.length > MAX_TAGS) throw new RangeError(`"${asset.title}" would have more than ${MAX_TAGS} tags`)
        AssetRepo.update(id, { ...update, tags })
      }
      if (add_to_collection !== undefined) CollectionRepo.addAssets(CollectionRepo.get(add_to_collection).id, ids)
      if (remove_from_collection !== undefined) CollectionRepo.removeAssets(remove_from_collection, ids)
      return ids.map((id) => AssetRepo.getById(id)!)
    })()
  },

  /** Every place that would lose this sound. */
  getUsage(id: number): AssetUsage {
    const db = getDb()
    const playlists = db.prepare(`
      SELECT p.id, p.name, p.investigation_id, i.title AS investigation FROM playlists p JOIN investigations i ON i.id = p.investigation_id
      WHERE p.id IN (SELECT playlist_id FROM playlist_items WHERE asset_id = ?) ORDER BY i.title, p.name, p.id`).all(id) as AssetUsage['playlists']
    const scenes = db.prepare(`
      SELECT s.id, s.name, s.investigation_id, i.title AS investigation FROM scenes s JOIN investigations i ON i.id = s.investigation_id
      WHERE s.music_asset_id = @id OR s.id IN (
        SELECT scene_id FROM scene_steps WHERE asset_id = @id
        UNION SELECT scene_id FROM scene_ambience_layers WHERE asset_id = @id
        UNION SELECT scene_id FROM scene_stings WHERE asset_id = @id
        UNION SELECT scene_id FROM scene_music_stems WHERE asset_id = @id
      ) ORDER BY i.title, s.name, s.id`).all({ id }) as AssetUsage['scenes']
    const soundboards = db.prepare(`
      SELECT i.id, i.title FROM investigations i JOIN investigation_soundboard b ON b.investigation_id = i.id
      WHERE b.asset_id = ? ORDER BY i.title, i.id`).all(id) as AssetUsage['soundboards']
    const chases = db.prepare('SELECT id, title FROM investigations WHERE chase_music_asset_id = ? ORDER BY title, id').all(id) as AssetUsage['chases']
    const slots = db.prepare("SELECT slot_id FROM native_sound_configs WHERE custom_asset_id = ? AND mode = 'custom' ORDER BY slot_id").pluck().all(id)
    const pools = db.prepare('SELECT pool_id FROM psychological_stingers WHERE asset_id = ?').pluck().all(id)
    const bouts = db.prepare('SELECT kind FROM bout_music WHERE asset_id = ?').pluck().all(id)
    const investigations = new Map([
      ...[...playlists, ...scenes].map((place) => [place.investigation_id, place.investigation] as const),
      ...[...soundboards, ...chases].map((place) => [place.id, place.title] as const)
    ])
    return {
      investigations: [...investigations].map(([investigationId, title]) => ({ id: investigationId, title })),
      playlists,
      scenes,
      soundboards,
      chases,
      nativeSlots: slots.filter(isNativeSoundId),
      psychologicalPools: STINGER_POOL_IDS.filter((pool) => pools.includes(pool)),
      boutMusic: BOUT_KINDS.filter((kind) => bouts.includes(kind))
    }
  },

  /** The sounds that some playlist, scene or effect uses. */
  getUsedIds(): number[] {
    return getDb().prepare(USED_IDS).pluck().all() as number[]
  },

  remove(id: number): void {
    getDb().prepare('DELETE FROM assets WHERE id = ?').run(id)
  },

  /** All of them, or none. */
  removeMany(ids: readonly number[]): void {
    getDb().transaction(() => ids.forEach((id) => AssetRepo.remove(id)))()
  }
}
