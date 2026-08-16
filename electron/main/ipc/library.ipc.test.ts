import Database from 'better-sqlite3'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { runMigrations } from '../../services/db/migrations/index.js'
import type { Playlist, PlaylistItem } from '../../../src/shared/types/investigation.types.js'

type Handler = (event: unknown, ...args: unknown[]) => unknown
const { handlers, connection } = vi.hoisted(() => ({
  handlers: new Map<string, Handler>(),
  connection: {} as { db: Database.Database }
}))

vi.mock('electron', () => ({
  ipcMain: { handle: (channel: string, handler: Handler) => handlers.set(channel, handler) }
}))
vi.mock('../../services/db/connection.js', () => ({ getDb: () => connection.db }))

const { AssetRepo } = await import('../../services/db/repositories/asset.repo.js')
const { registerLibraryHandlers } = await import('./library.ipc.js')
const { registerSessionLogHandlers } = await import('./session-log.ipc.js')
const { registerInvestigationHandlers } = await import('./investigation.ipc.js')
registerLibraryHandlers()
registerSessionLogHandlers()
registerInvestigationHandlers()

const invoke = (channel: string, ...args: unknown[]) => handlers.get(channel)!({}, ...args)

beforeEach(() => {
  connection.db = new Database(':memory:')
  connection.db.pragma('foreign_keys = ON')
  runMigrations(connection.db)
})

describe('asset channels', () => {
  const create = () => AssetRepo.create({ title: 'Chuva', type: 'ambience', file_path: '/sons/chuva.mp3' })

  it('changes only the fields that were sent, including volume zero', () => {
    const { id } = create()
    invoke('asset:update', id, { volume: 0 })
    expect(AssetRepo.getById(id)).toMatchObject({ title: 'Chuva', type: 'ambience', volume: 0 })
  })

  it('ignores the file path and SQL sent as a column name', () => {
    const { id } = create()
    invoke('asset:update', id, { file_path: '/etc/passwd', "title = 'x' --": 1 })
    expect(AssetRepo.getById(id)).toMatchObject({ title: 'Chuva', file_path: '/sons/chuva.mp3' })
  })

  it('saves what is done to the sound, each part by itself', () => {
    const { id } = create()
    const before = AssetRepo.getById(id)!
    const sound = {
      fade_in_ms: 200, fade_out_ms: 1500, pitch_semitones: -3.5, filter_type: 'bandpass', filter_hz: 1800, pan: -0.4,
      pitch_jitter_cents: 60, volume_jitter_db: 2, retrigger_mode: 'toggle', duck_ambient: 0
    }
    for (const [name, value] of Object.entries(sound)) invoke('asset:update', id, { [name]: value })
    expect(AssetRepo.getById(id)).toEqual({ ...before, ...sound })
    for (const change of [
      { fade_in_ms: 1.5 }, { fade_out_ms: -1 }, { pitch_semitones: 13 }, { filter_type: 'notch' }, { filter_hz: 10 }, { pan: 2 },
      { retrigger_mode: '' }, { duck_ambient: true }, { duck_ambient: 2 }, { volume_jitter_db: null }
    ]) expect(() => invoke('asset:update', id, change), JSON.stringify(change)).toThrow(Object.keys(change)[0])
    invoke('asset:update', id, { is_native_only: 1, cover_file: '../x.png' })
    expect(AssetRepo.getById(id)).toEqual({ ...before, ...sound })
  })

  it('rejects invalid values', () => {
    const { id } = create()
    expect(() => invoke('asset:update', id, { volume: 5 })).toThrow('volume')
    expect(() => invoke('asset:update', id, { volume: NaN })).toThrow('volume')
    expect(() => invoke('asset:update', id, { type: 'video' })).toThrow('type')
    expect(() => invoke('asset:update', '1 OR 1=1', { volume: 1 })).toThrow('id')
  })

  it('saves, moves and clears the cut without touching other fields', () => {
    const { id } = create()
    invoke('asset:update', id, { start_ms: 1500, end_ms: 4000 })
    expect(AssetRepo.getById(id)).toMatchObject({ title: 'Chuva', volume: 1, start_ms: 1500, end_ms: 4000 })
    invoke('asset:update', id, { volume: 0.5 })
    expect(AssetRepo.getById(id)).toMatchObject({ volume: 0.5, start_ms: 1500, end_ms: 4000 })
    invoke('asset:update', id, { start_ms: 0, end_ms: null })
    expect(AssetRepo.getById(id)).toMatchObject({ start_ms: 0, end_ms: null })
  })

  it('rejects an invalid cut', () => {
    const { id } = create()
    expect(() => invoke('asset:update', id, { start_ms: 4000, end_ms: 1500 })).toThrow('end_ms')
    expect(() => invoke('asset:update', id, { start_ms: -1, end_ms: null })).toThrow('start_ms')
    expect(() => invoke('asset:update', id, { start_ms: 1.5, end_ms: null })).toThrow('start_ms')
    expect(() => invoke('asset:update', id, { start_ms: 100 })).toThrow('end_ms')
    expect(() => invoke('asset:update', id, { end_ms: 100 })).toThrow('start_ms')
  })

  it('saves and clears the tempo and the key, each on its own', () => {
    const { id } = create()
    expect(AssetRepo.getById(id)).toMatchObject({ bpm: null, key: null })
    invoke('asset:update', id, { bpm: 92.5, key: 'F#m' })
    invoke('asset:update', id, { volume: 0.5 })
    expect(AssetRepo.getById(id)).toMatchObject({ bpm: 92.5, key: 'F#m', volume: 0.5 })
    invoke('asset:update', id, { bpm: null })
    expect(AssetRepo.getById(id)).toMatchObject({ bpm: null, key: 'F#m' })
    invoke('asset:update', id, { key: null })
    expect(AssetRepo.getById(id)).toMatchObject({ bpm: null, key: null })
  })

  it('rejects an impossible tempo and a key outside the list', () => {
    const { id } = create()
    for (const bpm of [0, 19, 301, NaN, Infinity, '90']) expect(() => invoke('asset:update', id, { bpm })).toThrow('bpm')
    for (const key of ['', 'H', 'c', 'Lá menor', 3]) expect(() => invoke('asset:update', id, { key })).toThrow('key')
    expect(AssetRepo.getById(id)).toMatchObject({ bpm: null, key: null })
  })

  it('replaces the tags only when they are sent, and returns them with the asset', () => {
    const { id } = create()
    expect(AssetRepo.getById(id)?.tags).toEqual([])
    invoke('asset:update', id, { tags: ['Tiros', ' tiros ', 'Armas'] })
    invoke('asset:update', id, { volume: 0.5 })
    expect(invoke('asset:getAll')).toMatchObject([{ id, volume: 0.5, tags: ['Tiros', 'Armas'] }])
    invoke('asset:update', id, { tags: [] })
    expect(AssetRepo.getById(id)?.tags).toEqual([])
  })

  it('rejects invalid tags and keeps the previous ones', () => {
    const { id } = create()
    invoke('asset:update', id, { tags: ['Tiros'] })
    expect(() => invoke('asset:update', id, { tags: 'Tiros' })).toThrow('tags')
    expect(() => invoke('asset:update', id, { tags: [1] })).toThrow('tag')
    expect(() => invoke('asset:update', id, { tags: ['x'.repeat(31)] })).toThrow('tag')
    expect(AssetRepo.getById(id)?.tags).toEqual(['Tiros'])
  })

  it('changes nothing when one of several fields is invalid', () => {
    const { id } = create()
    const before = AssetRepo.getById(id)
    expect(() => invoke('asset:update', id, { title: 'Outra', tags: ['Tiros'], bpm: 90, key: 'H' })).toThrow('key')
    expect(() => invoke('asset:update', id, { title: 'Outra', start_ms: 10, end_ms: 20 })).toThrow('end_ms')
    expect(AssetRepo.getById(id)).toEqual(before)
  })

  it('reports an asset that no longer exists, without leaving tags behind', () => {
    expect(() => invoke('asset:update', 99, { tags: ['Tiros'], bpm: 90 })).toThrow('asset 99 not found')
    expect(connection.db.prepare('SELECT * FROM asset_tags').all()).toEqual([])
    for (const id of [0, -1, 1.5, null, undefined]) expect(() => invoke('asset:delete', id)).toThrow('id')
  })

  it('deletes the tags with the asset', () => {
    const { id } = create()
    invoke('asset:update', id, { tags: ['Tiros'] })
    invoke('asset:delete', id)
    expect(connection.db.prepare('SELECT * FROM asset_tags').all()).toEqual([])
  })
})

describe('playlist channels', () => {
  const setUp = () => {
    const { id: investigation_id } = invoke('investigation:create', { title: 'A', type: 'oneshot', notes: '' }) as { id: number }
    const assets = ['A', 'B', 'C'].map((title) => AssetRepo.create({ title, type: 'music', file_path: `/${title}.mp3` }))
    const playlist = invoke('playlist:create', { investigation_id, name: 'Noite', mode: 'loop' }) as Playlist
    const items = assets.map(({ id: asset_id }, position) =>
      invoke('playlist:addItem', { playlist_id: playlist.id, asset_id, position }) as PlaylistItem)
    const read = () => invoke('playlist:getByInvestigation', investigation_id) as Playlist[]
    return { assets, playlist, ids: items.map(({ id }) => id), read }
  }
  const order = (playlist: Playlist) => playlist.items.map(({ id }) => id)

  it('returns a playlist with its items in order, and follows the library', () => {
    const { playlist, assets, ids, read } = setUp()
    expect(playlist.items).toEqual([])
    expect(order(read()[0])).toEqual(ids)
    invoke('asset:delete', assets[1].id)
    expect(order(read()[0])).toEqual([ids[0], ids[2]])
  })

  it('changes the name and the mode, and deletes with the items', () => {
    const { playlist, read } = setUp()
    invoke('playlist:update', playlist.id, { name: ' Dia ', mode: 'oneshot' })
    expect(read()[0]).toMatchObject({ name: 'Dia', mode: 'oneshot' })
    expect(() => invoke('playlist:update', playlist.id, { name: '', mode: 'loop' })).toThrow('name')
    expect(() => invoke('playlist:update', playlist.id, { name: 'x', mode: 'shuffle' })).toThrow('mode')
    expect(() => invoke('playlist:update', 99, { name: 'x', mode: 'loop' })).toThrow('not found')
    invoke('playlist:delete', playlist.id)
    expect(read()).toEqual([])
    expect(connection.db.prepare('SELECT * FROM playlist_items').all()).toEqual([])
    expect(() => invoke('playlist:delete', playlist.id)).toThrow('not found')
  })

  it('changes the order only with the complete list of its own items', () => {
    const { playlist, ids: [a, b, c], read } = setUp()
    invoke('playlist:reorder', playlist.id, [c, a, b])
    expect(order(read()[0])).toEqual([c, a, b])
    for (const wrong of [[a, b], [a, a, b], [a, b, 99], [a, b, c, 99]]) {
      expect(() => invoke('playlist:reorder', playlist.id, wrong)).toThrow('does not match')
    }
    expect(() => invoke('playlist:reorder', playlist.id, 'x')).toThrow('itemIds')
    expect(() => invoke('playlist:reorder', playlist.id, ['1 OR 1=1'])).toThrow('itemId')
    expect(order(read()[0])).toEqual([c, a, b])
  })
})

describe('session log channels', () => {
  it('saves and returns events', () => {
    const { id } = invoke('investigation:create', { title: 'A Assombração', type: 'oneshot', notes: '' }) as { id: number }
    invoke('session:log', [{ investigation_id: id, event_type: 'sfx_fired', payload_json: '{"assetId":1}', timestamp: '2026-12-22T20:00:00.000Z' }])
    expect(invoke('session:getLog', id)).toMatchObject([{ event_type: 'sfx_fired', payload_json: '{"assetId":1}' }])
  })

  it('rejects an unknown event', () => {
    expect(() => invoke('session:log', [{ investigation_id: 1, event_type: 'x', payload_json: null }])).toThrow('event_type')
  })
})
