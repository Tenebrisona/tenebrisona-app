import Database from 'better-sqlite3'
import { beforeEach, expect, it, vi } from 'vitest'
import { runMigrations } from '../../services/db/migrations/index.js'
import type { Playlist, PlaylistItem } from '../../../src/shared/types/investigation.types.js'

type Handler = (event: unknown, ...args: unknown[]) => unknown
const { handlers, connection } = vi.hoisted(() => ({
  handlers: new Map<string, Handler>(),
  connection: {} as { db: Database.Database }
}))
vi.mock('electron', () => ({
  app: { getPath: () => '/no-user-data' },
  ipcMain: { handle: (channel: string, handler: Handler) => handlers.set(channel, handler) }
}))
vi.mock('../../services/db/connection.js', () => ({ getDb: () => connection.db }))

const { AssetRepo } = await import('../../services/db/repositories/asset.repo.js')
const { registerLibraryHandlers } = await import('./library.ipc.js')
registerLibraryHandlers()

const invoke = (channel: string, ...args: unknown[]) => handlers.get(channel)!({}, ...args)
const list = (investigationId = 1) => invoke('playlist:getByInvestigation', investigationId) as Playlist[]
const create = (changes: object = {}) =>
  invoke('playlist:create', { investigation_id: 1, name: 'Porão', mode: 'loop', ...changes }) as Playlist
const addItem = (playlist_id: number, asset_id: number, position: unknown = 0) =>
  invoke('playlist:addItem', { playlist_id, asset_id, position }) as PlaylistItem
const items = () => connection.db.prepare('SELECT * FROM playlist_items ORDER BY id').all()

beforeEach(() => {
  connection.db = new Database(':memory:')
  connection.db.pragma('foreign_keys = ON')
  runMigrations(connection.db)
  connection.db.exec("INSERT INTO investigations (title, type) VALUES ('A', 'campaign'), ('B', 'oneshot')")
  for (const title of ['Chuva', 'Vento']) AssetRepo.create({ title, type: 'ambience', file_path: `/${title}.mp3` })
})

it('keeps the playlists of each investigation apart', () => {
  const cellar = create({ name: '  Porão ' })
  const attic = create({ investigation_id: 2, name: 'Sótão', mode: 'oneshot' })
  expect(cellar).toMatchObject({ investigation_id: 1, name: 'Porão', mode: 'loop' })
  expect(list(1)).toEqual([cellar])
  expect(list(2)).toEqual([attic])
  expect(list(99)).toEqual([])
})

it('refuses invalid playlists and an investigation that does not exist', () => {
  expect(() => invoke('playlist:create', null)).toThrow('playlist')
  expect(() => create({ name: ' ' })).toThrow('name')
  expect(() => create({ name: 'x'.repeat(201) })).toThrow('name')
  expect(() => create({ mode: 'shuffle' })).toThrow('mode')
  expect(() => create({ investigation_id: '1' })).toThrow('investigation_id')
  expect(() => create({ investigation_id: 99 })).toThrow('FOREIGN KEY')
  expect(() => invoke('playlist:getByInvestigation', '1 OR 1=1')).toThrow('id')
  expect(list()).toEqual([])
})

it('adds and removes one item at a time, even with the same sound twice', () => {
  const { id } = create()
  const [first, second] = [addItem(id, 1, 0), addItem(id, 1, 1)]
  invoke('playlist:removeItem', first.id)
  expect(items()).toEqual([{ id: second.id, playlist_id: id, asset_id: 1, position: 1 }])
})

it('refuses invalid items, and playlists or sounds that do not exist', () => {
  const { id } = create()
  for (const position of [-1, 1.5, NaN, '0', null, 100_001]) {
    expect(() => addItem(id, 1, position)).toThrow('position')
  }
  expect(() => addItem(0, 1)).toThrow('playlist_id')
  expect(() => addItem(99, 1)).toThrow('FOREIGN KEY')
  expect(() => addItem(id, 99)).toThrow('FOREIGN KEY')
  expect(() => invoke('playlist:removeItem', null)).toThrow('id')
  expect(items()).toEqual([])
})

it('takes a sound removed from the library out of the playlists, and keeps the rest', () => {
  const { id } = create()
  addItem(id, 1, 0)
  addItem(id, 2, 1)
  invoke('asset:delete', 1)
  expect(items()).toMatchObject([{ asset_id: 2 }])
  expect(list()).toHaveLength(1)
})

it('keeps the transition between tracks from 0 to 10 s, and copies it', () => {
  const change = (id: number, data: object) => invoke('playlist:update', id, { name: 'Porão', mode: 'loop', ...data })
  const { id, crossfade_ms } = create()
  expect(crossfade_ms).toBe(3000)
  for (const wrong of [-1, 10_001, 1500.5, '3000', null, NaN]) {
    expect(() => change(id, { crossfade_ms: wrong })).toThrow('crossfade_ms')
    expect(() => create({ crossfade_ms: wrong })).toThrow('crossfade_ms')
  }
  change(id, { crossfade_ms: 0 })
  // Left out, it stays
  change(id, { name: 'Sótão' })
  expect(list()).toMatchObject([{ name: 'Sótão', crossfade_ms: 0 }])
  expect(invoke('playlist:duplicate', id)).toMatchObject({ crossfade_ms: 0 })
  expect(create({ crossfade_ms: 10_000 }).crossfade_ms).toBe(10_000)
})
