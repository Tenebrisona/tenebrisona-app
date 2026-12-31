import Database from 'better-sqlite3'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { runMigrations } from '../../services/db/migrations/index.js'
import type { Collection } from '../../../src/shared/asset-metadata.js'
import { NEW_ASSET } from '../../../src/shared/testing/new-asset.js'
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
const { registerCollectionHandlers } = await import('./collection.ipc.js')
const { registerSessionLogHandlers } = await import('./session-log.ipc.js')
const { registerInvestigationHandlers } = await import('./investigation.ipc.js')
registerLibraryHandlers()
registerCollectionHandlers()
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
      pitch_jitter_cents: 60, volume_jitter_db: 2, pan_jitter: 0.5, retrigger_mode: 'toggle', duck_ambient: 0,
      spatial_path: 'stalk_nape', spatial_depth: 0.4, spatial_speed: 2.5
    }
    for (const [name, value] of Object.entries(sound)) invoke('asset:update', id, { [name]: value })
    expect(AssetRepo.getById(id)).toEqual({ ...before, ...sound })
    for (const change of [
      { fade_in_ms: 1.5 }, { fade_out_ms: -1 }, { pitch_semitones: 13 }, { filter_type: 'notch' }, { filter_hz: 10 }, { pan: 2 },
      { retrigger_mode: '' }, { duck_ambient: true }, { duck_ambient: 2 }, { volume_jitter_db: null },
      { spatial_path: 'auto' }, { spatial_path: null }, { spatial_depth: 1.1 }, { spatial_speed: 0.1 }, { spatial_speed: '1' }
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

  it('saves where a sound starts to be heard', () => {
    const { id } = create()
    invoke('asset:update', id, { first_sound_ms: 700 })
    expect(AssetRepo.getById(id)).toMatchObject({ first_sound_ms: 700 })
    for (const first_sound_ms of [-1, 0.5, NaN, '700']) expect(() => invoke('asset:update', id, { first_sound_ms })).toThrow('first_sound_ms')
    invoke('asset:update', id, { first_sound_ms: null })
    expect(AssetRepo.getById(id)).toMatchObject({ first_sound_ms: null })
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

describe('the card of a sound', () => {
  const create = (title = 'Chuva') => AssetRepo.create({ title, type: 'ambience', file_path: `/${title}.mp3`, original_filename: `${title}.mp3` }).id

  it('starts with only when it came and the name of its file', () => {
    expect(AssetRepo.getById(create())).toMatchObject({ ...NEW_ASSET, original_filename: 'Chuva.mp3', created_at: expect.stringMatching(/^\d{4}-/) })
  })

  it('saves each field by itself, and clears it with null', () => {
    const id = create()
    const before = AssetRepo.getById(id)!
    const voice = connection.db.prepare(`INSERT INTO voice_presets (name, pitch_semitones, formant_shift, bubble_rate, bubble_depth, distortion_drive,
      echo_delay_ms, echo_feedback, stereo_spread, reverb_mix, eq_low_db, eq_mid_db, eq_high_db, target_lufs, output_gain, quick_knobs)
      VALUES ('Coisa', 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, -18, 1, '[]')`).run().lastInsertRowid
    const card = {
      era: '1920s', intensity: 3, artist: 'Ana', album: 'Noite', mythos_affinity: 'level2', mood: 'tense', instrumentation: 'piano',
      time_signature: '3/4', intro_end_ms: 4000, space_kind: 'crypt', weather_time: 'storm', layer_role: 'texture', sfx_category: 'door',
      character_name: 'Corbitt', transcript_cue: 'Saiam', delivery_style: 'whisper', linked_voice_preset_id: voice,
      duration_ms: 90_000, measured_lufs: -21.5, peak_db: -0.3
    }
    const fixed = { favorite: 1, keeper_notes: 'Só no porão\nbaixo', color_accent: 'crimson' }
    for (const [name, value] of Object.entries({ ...card, ...fixed })) invoke('asset:update', id, { [name]: value })
    expect(AssetRepo.getById(id)).toEqual({ ...before, ...card, ...fixed })
    for (const name of Object.keys(card)) invoke('asset:update', id, { [name]: null })
    invoke('asset:update', id, { artist: '  ' })
    expect(AssetRepo.getById(id)).toEqual({ ...before, ...fixed })
    for (const name of Object.keys(fixed)) expect(() => invoke('asset:update', id, { [name]: null }), name).toThrow(name)
  })

  it('refuses what is not in the lists or in the ranges', () => {
    const id = create()
    for (const change of [
      { era: '1980s' }, { intensity: 4 }, { intensity: 1.5 }, { favorite: true }, { keeper_notes: 'x'.repeat(2001) }, { artist: 3 },
      { mythos_affinity: 1 }, { time_signature: '7/8' }, { intro_end_ms: 0 }, { color_accent: 'red' }, { duration_ms: 1.5 }, { measured_lufs: NaN },
      { pan_jitter: 1.1 }, { linked_voice_preset_id: '1' }
    ]) expect(() => invoke('asset:update', id, change), JSON.stringify(change)).toThrow(Object.keys(change)[0])
    expect(() => invoke('asset:update', id, { linked_voice_preset_id: 9 })).toThrow('voice preset 9 not found')
    invoke('asset:update', id, { original_filename: 'x', created_at: 'x' })
    expect(AssetRepo.getById(id)).toMatchObject({ original_filename: 'Chuva.mp3', created_at: expect.stringMatching(/^\d{4}-/) })
  })

  it('forgets the levels of a cut that changed, and keeps the ones that come with it', () => {
    const id = create()
    invoke('asset:update', id, { duration_ms: 9000, measured_lufs: -20, peak_db: -1 })
    invoke('asset:update', id, { start_ms: 100, end_ms: null })
    expect(AssetRepo.getById(id)).toMatchObject({ duration_ms: 9000, measured_lufs: null, peak_db: null })
    invoke('asset:update', id, { start_ms: 200, end_ms: null, measured_lufs: -19, peak_db: -2 })
    expect(AssetRepo.getById(id)).toMatchObject({ start_ms: 200, measured_lufs: -19, peak_db: -2 })
  })
})

describe('many sounds at once', () => {
  const create = (title: string, tags: string[] = []) => {
    const { id } = AssetRepo.create({ title, type: 'sfx', file_path: `/${title}.mp3` })
    invoke('asset:update', id, { tags })
    return id
  }

  it('adds and takes tags without touching the others, and fills a collection', () => {
    const [a, b] = [create('A', ['Porta', 'velho']), create('B')]
    const { id } = invoke('collection:create', { name: 'Casa', investigation_id: null }) as Collection
    const changed = invoke('asset:batchUpdate', [a, b, a], { add_tags: ['porta', 'casa'], remove_tags: ['VELHO'], era: 'gaslight', favorite: 1, add_to_collection: id })
    expect(changed).toMatchObject([{ id: a, tags: ['Porta', 'casa'], era: 'gaslight', favorite: 1 }, { id: b, tags: ['porta', 'casa'], era: 'gaslight' }])
    expect(invoke('collection:list')).toMatchObject([{ asset_ids: [a, b] }])
    invoke('asset:batchUpdate', [a], { remove_from_collection: id })
    expect(invoke('collection:list')).toMatchObject([{ asset_ids: [b] }])
  })

  it('changes all of them or none', () => {
    const [a, full] = [create('A'), create('B', Array.from({ length: 12 }, (_, i) => `t${i}`))]
    expect(() => invoke('asset:batchUpdate', [a, full], { era: 'pulp', add_tags: ['mais'] })).toThrow('tags')
    expect(() => invoke('asset:batchUpdate', [a, 99], { era: 'pulp' })).toThrow('asset 99 not found')
    expect(() => invoke('asset:batchUpdate', [a], { era: 'pulp', add_to_collection: 7 })).toThrow('collection 7 not found')
    expect(AssetRepo.getById(a)).toMatchObject({ era: null, tags: [] })
    invoke('asset:batchUpdate', [a], { title: 'X', volume: 0 })
    expect(AssetRepo.getById(a)).toMatchObject({ title: 'A', volume: 1 })
    for (const ids of [1, ['1'], [0], null]) expect(() => invoke('asset:batchUpdate', ids, {})).toThrow('ids')
  })

  it('removes every one of them, and refuses a bad list before removing any', () => {
    const [a, b, c] = [create('A'), create('B'), create('C')]
    expect(() => invoke('asset:batchDelete', [a, 'x'])).toThrow('ids')
    expect(AssetRepo.getAll()).toHaveLength(3)
    invoke('asset:batchDelete', [a, c])
    expect(AssetRepo.getAll().map(({ id }) => id)).toEqual([b])
  })
})

describe('where a sound is used', () => {
  it('names each place once, and leaves out an effect that went back to the sound of the app', () => {
    const { id } = AssetRepo.create({ title: 'A', type: 'music', file_path: '/a.mp3' })
    const spare = AssetRepo.create({ title: 'B', type: 'music', file_path: '/b.mp3' }).id
    const none = { investigations: [], playlists: [], scenes: [], soundboards: [], chases: [], nativeSlots: [], psychologicalPools: [], boutMusic: [] }
    expect(invoke('asset:getUsage', id)).toEqual(none)
    const { id: investigation_id } = invoke('investigation:create', { title: 'Arkham', type: 'oneshot', notes: '' }) as { id: number }
    const { id: playlist_id } = invoke('playlist:create', { investigation_id, name: 'Noite', mode: 'loop' }) as Playlist
    for (const position of [0, 1]) invoke('playlist:addItem', { playlist_id, asset_id: id, position })
    connection.db.exec(`
      INSERT INTO scenes (id, investigation_id, name) VALUES (5, ${investigation_id}, 'Porão');
      INSERT INTO scene_steps (scene_id, position, kind, asset_id) VALUES (5, 0, 'loop_start', ${id}), (5, 1, 'loop_stop', ${id});
      INSERT INTO psychological_stingers (pool_id, asset_id) VALUES ('phobia', ${id}), ('pool of another version', ${id});
      INSERT INTO bout_music (kind, asset_id) VALUES ('faint', ${id}), ('bout of another version', ${id});
      INSERT INTO native_sound_configs (slot_id, mode, custom_asset_id, volume) VALUES
        ('mythos.level2_drone', 'custom', ${id}, 1), ('mythos.vacuum_hum', 'synthetic', ${id}, 1), ('slot.of_another_version', 'custom', ${id}, 1);
    `)
    const place = { investigation_id, investigation: 'Arkham' }
    expect(invoke('asset:getUsage', id)).toEqual({
      investigations: [{ id: investigation_id, title: 'Arkham' }], playlists: [{ id: playlist_id, name: 'Noite', ...place }],
      scenes: [{ id: 5, name: 'Porão', ...place }], soundboards: [], chases: [], nativeSlots: ['mythos.level2_drone'], psychologicalPools: ['phobia'], boutMusic: ['faint']
    })
    expect(invoke('asset:getUsage', spare)).toEqual(none)
    expect(invoke('asset:getUsedIds')).toEqual([id])
  })

  it.each([
    ['a layer', 'INSERT INTO scene_ambience_layers (scene_id, asset_id) VALUES (5, 1)', { scenes: [{ id: 5 }], soundboards: [] }],
    ['a sting', 'INSERT INTO scene_stings (scene_id, asset_id) VALUES (5, 1)', { scenes: [{ id: 5 }], soundboards: [] }],
    ['a layer of its music', 'INSERT INTO scene_music_stems (scene_id, asset_id) VALUES (5, 1)', { scenes: [{ id: 5 }], soundboards: [] }],
    ['the music of a scene', 'UPDATE scenes SET music_asset_id = 1', { scenes: [{ id: 5 }], soundboards: [] }],
    ['the repertoire', 'INSERT INTO investigation_soundboard (investigation_id, asset_id) VALUES (3, 1)', { scenes: [], soundboards: [{ id: 3, title: 'Arkham' }] }],
    ['the music of a chase', 'UPDATE investigations SET chase_music_asset_id = 1 WHERE id = 3', { scenes: [], soundboards: [], chases: [{ id: 3, title: 'Arkham' }] }]
  ])('knows that %s uses it', (_place, sql, places) => {
    connection.db.exec(`
      INSERT INTO assets (id, title, type) VALUES (1, 'Chuva', 'ambience'), (2, 'Outro', 'sfx');
      INSERT INTO investigations (id, title, type) VALUES (3, 'Arkham', 'campaign');
      INSERT INTO scenes (id, investigation_id, name, kind) VALUES (5, 3, 'Porão', 'continuous');
      ${sql};
    `)
    expect(invoke('asset:getUsage', 1)).toMatchObject({ investigations: [{ id: 3, title: 'Arkham' }], playlists: [], ...places })
    expect(invoke('asset:getUsedIds')).toEqual([1])
    expect(invoke('asset:getUsage', 2)).toMatchObject({ investigations: [], scenes: [], soundboards: [] })
  })
})

describe('collection channels', () => {
  it('creates, renames, links to an investigation and deletes, without touching the sounds', () => {
    const { id: asset } = AssetRepo.create({ title: 'A', type: 'music', file_path: '/a.mp3' })
    const { id: investigation_id } = invoke('investigation:create', { title: 'Arkham', type: 'oneshot', notes: '' }) as { id: number }
    const made = invoke('collection:create', { name: ' Porto ', investigation_id: null }) as Collection
    expect(made).toEqual({ id: made.id, name: 'Porto', investigation_id: null, created_at: expect.any(String), asset_ids: [] })
    expect(invoke('collection:update', made.id, { investigation_id })).toEqual({ ...made, investigation_id })
    expect(invoke('collection:setAssets', made.id, [asset, asset])).toMatchObject({ asset_ids: [asset], investigation_id })
    expect(() => invoke('collection:setAssets', made.id, [99])).toThrow('FOREIGN KEY')
    expect(invoke('collection:list')).toMatchObject([{ asset_ids: [asset] }])
    invoke('collection:delete', made.id)
    expect(invoke('collection:list')).toEqual([])
    expect(AssetRepo.getAll()).toHaveLength(1)
  })

  it('refuses a bad name, and what does not exist', () => {
    for (const name of ['', 'x'.repeat(81), null]) expect(() => invoke('collection:create', { name, investigation_id: null })).toThrow('name')
    expect(() => invoke('collection:create', { name: 'A' })).toThrow('investigation_id')
    expect(() => invoke('collection:create', { name: 'A', investigation_id: 9 })).toThrow('investigation 9 not found')
    for (const channel of ['collection:update', 'collection:delete', 'collection:setAssets']) expect(() => invoke(channel, 9, channel.endsWith('s') ? [] : {})).toThrow('not found')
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
