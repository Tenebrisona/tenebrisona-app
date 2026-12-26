import { getDb } from '../connection.js'
import { PLAYLIST_CROSSFADE_MS } from '../../../../src/shared/types/investigation.types.js'
import type { Playlist, PlaylistItem } from '../../../../src/shared/types/investigation.types.js'
import { copyName } from './copy-name.js'
import { reorderRows } from './reorder.js'
import type { PlaylistInput, PlaylistItemInput, PlaylistUpdate } from '../../../../src/shared/types/ipc.js'

type PlaylistRow = Omit<Playlist, 'items'>

function getItems(playlistId: number): PlaylistItem[] {
  return getDb()
    .prepare('SELECT * FROM playlist_items WHERE playlist_id = ? ORDER BY position ASC, id ASC')
    .all(playlistId) as PlaylistItem[]
}

function assertFound(changes: number, id: number): void {
  if (changes === 0) throw new Error(`playlist ${id} not found`)
}

export const PlaylistRepo = {
  getByInvestigation(investigationId: number): Playlist[] {
    const rows = getDb()
      .prepare('SELECT * FROM playlists WHERE investigation_id = ? ORDER BY position ASC, id ASC')
      .all(investigationId) as PlaylistRow[]
    return rows.map((row) => ({ ...row, items: getItems(row.id) }))
  },

  create(data: PlaylistInput): Playlist {
    const db = getDb()
    const result = db
      .prepare(`INSERT INTO playlists (investigation_id, name, mode, show_in_live, crossfade_ms, position)
        VALUES (@investigation_id, @name, @mode, @show_in_live, @crossfade_ms, (SELECT COALESCE(MAX(position) + 1, 0) FROM playlists WHERE investigation_id = @investigation_id))`)
      .run({ show_in_live: 1, crossfade_ms: PLAYLIST_CROSSFADE_MS.default, ...data })
    return PlaylistRepo.get(result.lastInsertRowid as number)
  },

  get(id: number): Playlist {
    const row = getDb().prepare('SELECT * FROM playlists WHERE id = ?').get(id) as PlaylistRow | undefined
    if (!row) throw new Error(`playlist ${id} not found`)
    return { ...row, items: getItems(id) }
  },

  /** What is left out keeps its value. */
  update(id: number, { name, mode, show_in_live, crossfade_ms }: PlaylistUpdate): void {
    const { changes } = getDb()
      .prepare('UPDATE playlists SET name = ?, mode = ?, show_in_live = COALESCE(?, show_in_live), crossfade_ms = COALESCE(?, crossfade_ms) WHERE id = ?')
      .run(name, mode, show_in_live ?? null, crossfade_ms ?? null, id)
    assertFound(changes, id)
  },

  setShowInLive(id: number, isShown: boolean): void {
    assertFound(getDb().prepare('UPDATE playlists SET show_in_live = ? WHERE id = ?').run(isShown ? 1 : 0, id).changes, id)
  },

  /** With its tracks. In another investigation it keeps its name. */
  duplicate(id: number, investigationId?: number): Playlist {
    const db = getDb()
    return db.transaction(() => {
      const { investigation_id, name, mode, show_in_live, crossfade_ms, items } = PlaylistRepo.get(id)
      const copy = PlaylistRepo.create({
        investigation_id: investigationId ?? investigation_id, name: investigationId === undefined ? copyName(name) : name, mode, show_in_live, crossfade_ms
      })
      for (const { asset_id, position } of items) PlaylistRepo.addItem({ playlist_id: copy.id, asset_id, position })
      return PlaylistRepo.get(copy.id)
    })()
  },

  /** All or nothing, as `reorder`. */
  reorderAll(investigationId: number, playlistIds: number[]): void {
    reorderRows('playlists', investigationId, playlistIds)
  },

  remove(id: number): void {
    assertFound(getDb().prepare('DELETE FROM playlists WHERE id = ?').run(id).changes, id)
  },

  addItem(data: PlaylistItemInput): PlaylistItem {
    const db = getDb()
    const result = db
      .prepare('INSERT INTO playlist_items (playlist_id, asset_id, position) VALUES (?, ?, ?)')
      .run(data.playlist_id, data.asset_id, data.position)
    return db.prepare('SELECT * FROM playlist_items WHERE id = ?').get(result.lastInsertRowid) as PlaylistItem
  },

  removeItem(itemId: number): void {
    getDb().prepare('DELETE FROM playlist_items WHERE id = ?').run(itemId)
  },

  /** All or nothing: a list that does not match the items of the playlist changes nothing. */
  reorder(id: number, itemIds: number[]): void {
    const db = getDb()
    db.transaction(() => {
      const current = new Set(getItems(id).map((item) => item.id))
      const isComplete = itemIds.length === current.size && new Set(itemIds).size === current.size
      if (!isComplete || !itemIds.every((itemId) => current.has(itemId))) {
        throw new Error(`the new order does not match the items of playlist ${id}`)
      }
      const move = db.prepare('UPDATE playlist_items SET position = ? WHERE id = ?')
      itemIds.forEach((itemId, position) => move.run(position, itemId))
    })()
  }
}
