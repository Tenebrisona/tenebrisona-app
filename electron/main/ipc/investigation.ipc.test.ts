import Database from 'better-sqlite3'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { runMigrations } from '../../services/db/migrations/index.js'
import type { InvestigationLoadout, InvestigationSummary, Playlist, Scene } from '../../../src/shared/types/investigation.types.js'
import { NOTES_MAX_LENGTH } from '../../../src/shared/types/investigation.types.js'

type Handler = (event: unknown, ...args: unknown[]) => unknown
const { handlers, connection } = vi.hoisted(() => ({
  handlers: new Map<string, Handler>(),
  connection: {} as { db: Database.Database }
}))

vi.mock('electron', () => ({
  app: { getPath: () => '/no-user-data' },
  ipcMain: { handle: (channel: string, handler: Handler) => handlers.set(channel, handler) }
}))
const { backUpBeforeDeleting } = vi.hoisted(() => ({ backUpBeforeDeleting: vi.fn() }))
vi.mock('./backup.ipc.js', () => ({ backUpBeforeDeleting }))
vi.mock('../../services/db/connection.js', () => ({ getDb: () => connection.db }))

const { registerInvestigationHandlers } = await import('./investigation.ipc.js')
const { registerInvestigatorHandlers } = await import('./investigator.ipc.js')
const { registerSessionLogHandlers } = await import('./session-log.ipc.js')
const { registerSceneHandlers } = await import('./scene.ipc.js')
const { registerLibraryHandlers } = await import('./library.ipc.js')
registerInvestigationHandlers()
registerInvestigatorHandlers()
registerSessionLogHandlers()
registerLibraryHandlers()
registerSceneHandlers()

const invoke = (channel: string, ...args: unknown[]) => handlers.get(channel)!({}, ...args)
const getAll = () => invoke('investigation:getAll') as InvestigationSummary[]
const create = (title = 'A Assombração') =>
  invoke('investigation:create', { title, type: 'oneshot', notes: '' }) as InvestigationSummary

const addInvestigator = (investigation_id: number, sanity: number, status = 'alive') =>
  invoke('investigator:create', {
    investigation_id, player_name: 'J', character_name: 'P', status,
    mind: { sanity, mythos: 0, dayStart: sanity, dayLoss: 0, phase: { name: sanity === 0 ? 'permanent' : 'sane' } }
  })

beforeEach(() => {
  connection.db = new Database(':memory:')
  connection.db.pragma('foreign_keys = ON')
  runMigrations(connection.db)
})

describe('investigation channels', () => {
  it('creates with trimmed text and no invented totals', () => {
    invoke('investigation:create', { title: '  Máscaras  ', type: 'campaign', notes: ' Nova York, 1925 ' })
    expect(getAll()).toMatchObject([
      {
        title: 'Máscaras', type: 'campaign', notes: 'Nova York, 1925', archived: 0,
        investigator_count: 0, average_sanity: null, lowest_sanity: null, event_count: 0
      }
    ])
  })

  it('rejects invalid values', () => {
    const { id } = create()
    expect(() => invoke('investigation:create', { title: '   ', type: 'oneshot', notes: '' })).toThrow('title')
    expect(() => invoke('investigation:create', { title: 'x', type: 'saga', notes: '' })).toThrow('type')
    expect(() => invoke('investigation:update', id, { notes: 'x'.repeat(NOTES_MAX_LENGTH + 1) })).toThrow('notes')
    expect(() => invoke('investigation:setArchived', id, 1)).toThrow('archived')
    expect(() => invoke('investigation:delete', '1 OR 1=1')).toThrow('id')
  })

  it('changes only the fields that were sent and can clear the notes', () => {
    const { id } = invoke('investigation:create', { title: 'A', type: 'campaign', notes: 'n' }) as InvestigationSummary
    invoke('investigation:update', id, { title: 'B' })
    expect(getAll()).toMatchObject([{ title: 'B', type: 'campaign', notes: 'n' }])
    invoke('investigation:update', id, { notes: '' })
    expect(getAll()).toMatchObject([{ title: 'B', notes: '' }])
  })

  it('archives and restores, and keeps archived ones in the list', () => {
    const { id } = create()
    invoke('investigation:setArchived', id, true)
    expect(getAll()).toMatchObject([{ archived: 1 }])
    invoke('investigation:setArchived', id, false)
    expect(getAll()).toMatchObject([{ archived: 0 }])
  })

  it('counts playlists without mixing them with the investigators', () => {
    const { id } = create()
    for (const name of ['Rua', 'Porão']) invoke('playlist:create', { investigation_id: id, name, mode: 'loop' })
    for (const sanity of [40, 50, 60]) addInvestigator(id, sanity)
    expect(getAll()).toMatchObject([{ playlist_count: 2, investigator_count: 3, average_sanity: 50 }])
    invoke('investigation:delete', id)
    expect(invoke('playlist:getByInvestigation', id)).toEqual([])
  })

  it('summarizes investigators and leaves the dead out of the sanity', () => {
    const { id } = create()
    const add = (sanity: number, status: string) => addInvestigator(id, sanity, status)
    add(60, 'alive')
    add(31, 'insane')
    add(0, 'dead')
    invoke('session:log', [
      { investigation_id: id, event_type: 'session_start', payload_json: null, timestamp: '2026-12-22T20:00:00.000Z' },
      { investigation_id: id, event_type: 'session_end', payload_json: null, timestamp: '2026-12-22T20:00:00.000Z' }
    ])
    expect(getAll()).toMatchObject([
      { investigator_count: 3, insane_count: 1, dead_count: 1, average_sanity: 46, lowest_sanity: 31, event_count: 2 }
    ])
  })

  it('deletes only the chosen one, with its related rows', () => {
    const kept = create('Fica')
    const { id } = create('Sai')
    addInvestigator(id, 50)
    invoke('session:log', [{ investigation_id: id, event_type: 'session_start', payload_json: null, timestamp: '2026-12-22T20:00:00.000Z' }])
    // Without a copy, nothing is deleted
    backUpBeforeDeleting.mockImplementationOnce(() => { throw new Error('disk full') })
    expect(() => invoke('investigation:delete', id)).toThrow('disk full')
    expect(getAll()).toHaveLength(2)
    invoke('investigation:delete', id)
    expect(backUpBeforeDeleting).toHaveBeenCalledTimes(2)
    expect(getAll().map((item) => item.id)).toEqual([kept.id])
    expect(invoke('investigator:getByInvestigation', id)).toEqual([])
    expect(invoke('session:getLog', id)).toEqual([])
  })

  it('reports an investigation that no longer exists', () => {
    expect(() => invoke('investigation:update', 99, { title: 'x' })).toThrow('not found')
    expect(() => invoke('investigation:setArchived', 99, true)).toThrow('not found')
    expect(() => invoke('investigation:delete', 99)).toThrow('not found')
  })
})

describe('what goes to Ao Vivo', () => {
  it('starts with everything, and saves the choices without losing the others', () => {
    const { id } = create()
    expect(getAll()).toMatchObject([{ era: null, default_collection_id: null, soundboard_scope: 'all', live_voice_enabled: 1, last_opened_at: null }])
    invoke('investigation:update', id, { era: 'gaslight', soundboard_scope: 'curated', live_voice_enabled: 0 })
    invoke('investigation:update', id, { title: 'B' })
    expect(getAll()).toMatchObject([{ title: 'B', era: 'gaslight', soundboard_scope: 'curated', live_voice_enabled: 0 }])
    invoke('investigation:update', id, { era: null })
    expect(getAll()).toMatchObject([{ era: null }])
    invoke('investigation:touch', id)
    expect(getAll()[0].last_opened_at).toMatch(/^\d{4}-/)
    expect(() => invoke('investigation:touch', 99)).toThrow('not found')
    for (const [name, value] of [['era', '1980s'], ['soundboard_scope', 'x'], ['live_voice_enabled', true]] as const) {
      expect(() => invoke('investigation:update', id, { [name]: value })).toThrow(name)
    }
    expect(() => invoke('investigation:update', id, { default_collection_id: 9 })).toThrow('collection 9 not found')
  })

  it('makes the collection of a new investigation with it, and goes on without a deleted one', () => {
    const { id, default_collection_id } = invoke('investigation:create', {
      title: 'Máscaras '.repeat(20), type: 'campaign', notes: '', create_collection: true
    }) as InvestigationSummary
    expect(getAll()).toMatchObject([{ soundboard_scope: 'collection' }])
    expect(connection.db.prepare('SELECT id, investigation_id FROM collections').all()).toEqual([{ id: default_collection_id, investigation_id: id }])
    connection.db.exec('DELETE FROM collections')
    expect(getAll()).toMatchObject([{ default_collection_id: null }])
  })

  it('keeps the repertoire in order and the voices, all or nothing', () => {
    const { id } = create()
    connection.db.exec("INSERT INTO assets (id, title, type) VALUES (1, 'A', 'sfx'), (2, 'B', 'sfx'), (3, 'C', 'ambience')")
    const loadout = () => invoke('investigation:getLoadout', id) as InvestigationLoadout
    expect(loadout()).toEqual({ asset_ids: [], voice_preset_ids: [] })
    invoke('investigation:setSoundboard', id, [3, 1, 2])
    expect(() => invoke('investigation:setSoundboard', id, [1, 99])).toThrow('FOREIGN KEY')
    expect(() => invoke('investigation:setVoices', id, [99])).toThrow('FOREIGN KEY')
    expect(loadout().asset_ids).toEqual([3, 1, 2])
    invoke('asset:delete', 1)
    expect(loadout().asset_ids).toEqual([3, 2])
    expect(() => invoke('investigation:setSoundboard', 99, [])).toThrow('not found')
    expect(() => invoke('investigation:setSoundboard', id, ['1'])).toThrow('assetIds')
  })

  it('counts the sounds without a file once each, and tells when the last play started', () => {
    const { id } = create()
    connection.db.exec(`
      INSERT INTO assets (id, title, type, missing_flag) VALUES (1, 'A', 'music', 1), (2, 'B', 'sfx', 1), (3, 'C', 'sfx', 0), (4, 'D', 'sfx', 1);
      INSERT INTO scenes (id, investigation_id, name, kind, music_asset_id) VALUES (1, ${id}, 'X', 'continuous', 1);
      INSERT INTO scene_stings (scene_id, asset_id) VALUES (1, 2), (1, 3);
      INSERT INTO scene_music_stems (scene_id, asset_id) VALUES (1, 4);
    `)
    invoke('investigation:setSoundboard', id, [2, 3])
    const start = (timestamp: string) => ({ investigation_id: id, event_type: 'session_start', payload_json: null, timestamp })
    invoke('session:log', [start('2026-12-22T20:00:00.000Z'), start('2026-12-20T20:00:00.000Z')])
    expect(getAll()).toMatchObject([{ missing_asset_count: 3, last_session_at: '2026-12-22 20:00:00.000' }])
  })

  it('takes who is away out of the session without touching the sheet', () => {
    const { id } = create()
    const { id: who, ...sheet } = addInvestigator(id, 40) as Record<string, unknown>
    expect(sheet).toMatchObject({ in_session: 1 })
    invoke('investigator:update', who, { ...sheet, in_session: 0 })
    expect(invoke('investigator:getByInvestigation', id)).toEqual([{ id: who, ...sheet, in_session: 0 }])
    invoke('investigator:update', who, { ...sheet, in_session: undefined })
    expect(invoke('investigator:getByInvestigation', id)).toMatchObject([{ in_session: 0 }])
    expect(() => invoke('investigator:update', who, { ...sheet, in_session: 2 })).toThrow('in_session')
  })
})

it('duplicates the preparation, and neither the people nor the files', () => {
  const { id } = create()
  connection.db.exec("INSERT INTO assets (id, title, type) VALUES (1, 'A', 'music'), (2, 'B', 'sfx'), (3, 'C', 'ambience')")
  addInvestigator(id, 50)
  const playlist = invoke('playlist:create', { investigation_id: id, name: 'Noite', mode: 'loop', show_in_live: 0 }) as Playlist
  invoke('playlist:addItem', { playlist_id: playlist.id, asset_id: 1, position: 0 })
  invoke('scene:create', { investigation_id: id, name: 'Porta', steps: [{ delay_ms: 0, kind: 'effect', asset_id: 2 }] })
  invoke('scene:create', {
    investigation_id: id, name: 'Cais', kind: 'continuous', notes: 'neblina', show_in_live: 0, music_mode: 'playlist', playlist_id: playlist.id, music_asset_id: null,
    music_volume: 0.5, mythos_level: 2, ambience_layers: [{ asset_id: 3, volume: 0.4, enabled: 1, levels_mask: 1 }], stings: [{ asset_id: 2, volume: 1, enabled: 0, levels_mask: 4 }],
    use_music_stems: 1, music_stems: [{ asset_id: 1, volume: 0.7, enabled: 1, levels_mask: 6 }], replaces_mythos_layers: 1, sting_mythos_scale: 1, spatial_stings: 1,
    sting_min_interval_s: 8, sting_max_interval_s: 20, crossfade_ms: 3000
  })
  invoke('investigation:setSoundboard', id, [2, 3])
  invoke('investigation:update', id, { era: 'pulp', soundboard_scope: 'curated' })

  const copy = invoke('investigation:duplicate', id) as InvestigationSummary
  expect(copy).toMatchObject({ title: 'A Assombração (cópia)', era: 'pulp', soundboard_scope: 'curated', investigator_count: 0, playlist_count: 1, scene_count: 2 })
  const [copied] = invoke('playlist:getByInvestigation', copy.id) as Playlist[]
  expect(copied).toMatchObject({ name: 'Noite', show_in_live: 0, items: [{ asset_id: 1 }] })
  const plain = (scene: Scene) => ({ ...scene, id: 0, investigation_id: 0 })
  const [steps, atmosphere] = (invoke('scene:getByInvestigation', id) as Scene[]).map(plain)
  expect((invoke('scene:getByInvestigation', copy.id) as Scene[]).map(plain)).toEqual([steps, { ...atmosphere, playlist_id: copied.id }])
  expect(atmosphere).toMatchObject({
    use_music_stems: 1, replaces_mythos_layers: 1, sting_mythos_scale: 1, spatial_stings: 1, music_stems: [{ asset_id: 1, volume: 0.7, levels_mask: 6 }],
    ambience_layers: [{ levels_mask: 1 }], stings: [{ levels_mask: 4 }]
  })
  expect(invoke('investigation:getLoadout', copy.id)).toEqual({ asset_ids: [2, 3], voice_preset_ids: [] })
  expect(connection.db.prepare('SELECT COUNT(*) FROM assets').pluck().get()).toBe(3)
  expect(() => invoke('investigation:duplicate', 99)).toThrow('not found')
})

describe('the chase of an investigation', () => {
  beforeEach(() => void connection.db.exec("INSERT INTO assets (id, title, type, missing_flag) VALUES (1, 'Corrida', 'music', 1), (2, 'Porta', 'sfx', 0)"))
  const playlistOf = (investigation_id: number) => (invoke('playlist:create', { investigation_id, name: 'Fuga', mode: 'loop' }) as Playlist).id

  it('starts on foot and with the music of the scene, and saves what was chosen', () => {
    const { id } = create()
    expect(getAll()).toMatchObject([{ chase_style: 'foot', chase_music_mode: 'keep', chase_playlist_id: null, chase_music_asset_id: null, missing_asset_count: 0 }])
    const chase = { chase_style: 'vehicle', chase_music_mode: 'track', chase_playlist_id: playlistOf(id), chase_music_asset_id: 1 }
    invoke('investigation:update', id, chase)
    invoke('investigation:update', id, { title: 'B' })
    expect(getAll()).toMatchObject([{ title: 'B', ...chase, missing_asset_count: 1 }])
  })

  it('refuses what cannot be played', () => {
    const { id } = create()
    const other = playlistOf(create('Outra').id)
    const refused: [Record<string, unknown>, string][] = [
      [{ chase_style: 'boat' }, 'chase_style'], [{ chase_music_mode: 'loud' }, 'chase_music_mode'],
      [{ chase_playlist_id: other }, `playlist ${other} not found`], [{ chase_playlist_id: '1' }, 'chase_playlist_id'],
      [{ chase_music_asset_id: 9 }, 'asset 9 not found'], [{ chase_music_asset_id: 2 }, 'not music']
    ]
    for (const [change, reason] of refused) expect(() => invoke('investigation:update', id, change), reason).toThrow(reason)
  })

  it('goes to the copy, which plays its own playlist', () => {
    const { id } = create()
    const playlist = playlistOf(id)
    invoke('investigation:update', id, { chase_style: 'cosmic', chase_music_mode: 'playlist', chase_playlist_id: playlist, chase_music_asset_id: 1 })
    const copy = invoke('investigation:duplicate', id) as InvestigationSummary
    const [copied] = invoke('playlist:getByInvestigation', copy.id) as Playlist[]
    expect(copied.id).not.toBe(playlist)
    expect(copy).toMatchObject({ chase_style: 'cosmic', chase_music_mode: 'playlist', chase_playlist_id: copied.id, chase_music_asset_id: 1 })
  })
})
