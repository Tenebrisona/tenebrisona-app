import Database from 'better-sqlite3'
import { beforeEach, expect, it, vi } from 'vitest'
import { runMigrations } from '../../services/db/migrations/index.js'
import type { ContinuousScene, SceneStep, SequentialScene } from '../../../src/shared/types/investigation.types.js'

type Handler = (event: unknown, ...args: unknown[]) => unknown
const { handlers, connection } = vi.hoisted(() => ({
  handlers: new Map<string, Handler>(),
  connection: {} as { db: Database.Database }
}))

vi.mock('electron', () => ({
  app: { getPath: () => '/no-user-data' },
  ipcMain: { handle: (channel: string, handler: Handler) => handlers.set(channel, handler) }
}))
vi.mock('./backup.ipc.js', () => ({ backUpBeforeDeleting: vi.fn() }))
vi.mock('../../services/db/connection.js', () => ({ getDb: () => connection.db }))

const { registerSceneHandlers } = await import('./scene.ipc.js')
const { registerLibraryHandlers } = await import('./library.ipc.js')
const { registerInvestigationHandlers } = await import('./investigation.ipc.js')
registerSceneHandlers()
registerLibraryHandlers()
registerInvestigationHandlers()

const invoke = (channel: string, ...args: unknown[]) => handlers.get(channel)!({}, ...args)
const read = () => invoke('scene:getByInvestigation', 1) as SequentialScene[]
const countSteps = () => connection.db.prepare('SELECT COUNT(*) FROM scene_steps').pluck().get()

const STEPS: SceneStep[] = [
  { delay_ms: 0, kind: 'stop_all' },
  { delay_ms: 2000, kind: 'effect', asset_id: 1 },
  { delay_ms: 500, kind: 'loop_start', asset_id: 2 },
  { delay_ms: 0, kind: 'level', level: 3 },
  { delay_ms: 0, kind: 'vacuum_on' }
]
const create = (steps: unknown = STEPS) =>
  invoke('scene:create', { investigation_id: 1, name: ' A porta ', steps }) as SequentialScene

beforeEach(() => {
  connection.db = new Database(':memory:')
  connection.db.pragma('foreign_keys = ON')
  runMigrations(connection.db)
  connection.db.exec(`
    INSERT INTO investigations (id, title, type) VALUES (1, 'A', 'campaign');
    INSERT INTO assets (id, title, type) VALUES (1, 'Porta', 'sfx'), (2, 'Chuva', 'ambience');
  `)
})

it('saves the steps in order, and replaces them on update', () => {
  const scene = create()
  expect(scene).toEqual({ id: scene.id, investigation_id: 1, name: 'A porta', notes: '', show_in_live: 1, position: 0, kind: 'sequential', steps: STEPS })
  expect(read()).toEqual([scene])
  const steps = [...STEPS].reverse()
  invoke('scene:update', scene.id, { name: 'Outra', steps })
  expect(read()).toEqual([{ ...scene, name: 'Outra', steps }])
  expect(() => invoke('scene:update', 99, { name: 'Outra', steps })).toThrow('not found')
  invoke('scene:delete', scene.id)
  expect(read()).toEqual([])
  expect(countSteps()).toBe(0)
})

it('changes nothing when one of the steps cannot be saved', () => {
  const scene = create()
  const steps = [{ delay_ms: 0, kind: 'stop_all' }, { delay_ms: 0, kind: 'effect', asset_id: 99 }]
  expect(() => invoke('scene:update', scene.id, { name: 'Outra', steps })).toThrow('FOREIGN KEY')
  expect(() => create(steps)).toThrow('FOREIGN KEY')
  expect(read()).toEqual([scene])
})

it('drops the steps of a sound that left the library', () => {
  create()
  invoke('asset:delete', 1)
  expect(read()[0].steps.map(({ kind }) => kind)).toEqual(['stop_all', 'loop_start', 'level', 'vacuum_on'])
})

it('deletes the scenes with the investigation', () => {
  create()
  expect(invoke('investigation:getAll')).toMatchObject([{ scene_count: 1 }])
  invoke('investigation:delete', 1)
  expect(read()).toEqual([])
  expect(countSteps()).toBe(0)
})

it('rejects invalid steps, and ignores fields of another kind', () => {
  const step = (data: object) => () => create([{ delay_ms: 0, ...data }])
  expect(step({ kind: 'explode' })).toThrow('kind')
  expect(step({ kind: 'effect' })).toThrow('asset_id')
  expect(step({ kind: 'effect', asset_id: '1 OR 1=1' })).toThrow('asset_id')
  expect(step({ kind: 'level', level: 4 })).toThrow('level')
  expect(step({ kind: 'level', level: 1.5 })).toThrow('level')
  expect(step({ kind: 'stop_all', delay_ms: -1 })).toThrow('delay_ms')
  expect(step({ kind: 'stop_all', delay_ms: 600_001 })).toThrow('delay_ms')
  expect(step({ kind: 'stop_all', delay_ms: NaN })).toThrow('delay_ms')
  expect(() => create('x')).toThrow('steps')
  expect(() => create([])).toThrow('steps')
  expect(() => create(Array(51).fill(STEPS[0]))).toThrow('steps')
  expect(read()).toEqual([])
  const scene = create([{ delay_ms: 0, kind: 'stop_all', asset_id: 1, level: 2, "kind = 'x' --": 1 }])
  expect(scene.steps).toEqual([{ delay_ms: 0, kind: 'stop_all' }])
})

const ATMOSPHERE = {
  name: 'Cais', kind: 'continuous', notes: 'Ao chegar', show_in_live: 1, music_mode: 'track', playlist_id: null, music_asset_id: 3, music_volume: 0.6, mythos_level: 2,
  use_music_stems: 0, music_stems: [], replaces_mythos_layers: 0, sting_mythos_scale: 0, spatial_stings: 0,
  ambience_layers: [{ asset_id: 2, volume: 0.4, enabled: 1, levels_mask: 3 }], stings: [{ asset_id: 1, volume: 0.9, enabled: 0, levels_mask: 7 }],
  sting_min_interval_s: 8, sting_max_interval_s: 20.5, crossfade_ms: 3000
} as const
const createAtmosphere = (change: object = {}) => invoke('scene:create', { investigation_id: 1, ...ATMOSPHERE, ...change }) as ContinuousScene

it('saves a continuous scene, and turns it into a sequence and back', () => {
  connection.db.exec("INSERT INTO assets (id, title, type) VALUES (3, 'Valsa', 'music')")
  const scene = createAtmosphere()
  expect(scene).toEqual({ ...ATMOSPHERE, id: scene.id, investigation_id: 1, position: 0 })
  expect(invoke('scene:update', scene.id, { name: 'Passos', steps: STEPS })).toEqual({
    id: scene.id, investigation_id: 1, name: 'Passos', notes: 'Ao chegar', show_in_live: 1, position: 0, kind: 'sequential', steps: STEPS
  })
  expect(connection.db.prepare('SELECT COUNT(*) FROM scene_stings').pluck().get()).toBe(0)
  expect(invoke('scene:update', scene.id, ATMOSPHERE)).toEqual(scene)
  expect(countSteps()).toBe(0)
  for (const id of [1, 2, 3]) invoke('asset:delete', id)
  expect(read()).toMatchObject([{ music_asset_id: null, ambience_layers: [], stings: [] }])
})

const STEMS = {
  music_mode: 'keep', music_asset_id: null, use_music_stems: 1, replaces_mythos_layers: 1, sting_mythos_scale: 1, spatial_stings: 1,
  music_stems: [{ asset_id: 4, volume: 0.5, enabled: 1, levels_mask: 6 }, { asset_id: 3, volume: 1, enabled: 0, levels_mask: 1 }]
} as const

it('saves the layers of the music in order, copies them, and lets go of one that left the library', () => {
  connection.db.exec("INSERT INTO assets (id, title, type) VALUES (3, 'Valsa', 'music'), (4, 'Coral', 'music')")
  const scene = createAtmosphere(STEMS)
  expect(scene).toMatchObject(STEMS)
  expect(invoke('scene:duplicate', scene.id)).toMatchObject({ ...STEMS, ambience_layers: ATMOSPHERE.ambience_layers })
  invoke('asset:delete', 4)
  expect(read()).toMatchObject([{ music_stems: [STEMS.music_stems[1]] }, { music_stems: [STEMS.music_stems[1]] }])
  // Another music takes them away
  expect(invoke('scene:update', scene.id, { ...ATMOSPHERE, music_stems: STEMS.music_stems })).toMatchObject({ use_music_stems: 0, music_stems: [] })
})

it('plays at every level a scene that says nothing about them', () => {
  connection.db.exec("INSERT INTO assets (id, title, type) VALUES (3, 'Valsa', 'music')")
  const scene = createAtmosphere({
    use_music_stems: undefined, music_stems: undefined, replaces_mythos_layers: undefined, sting_mythos_scale: undefined, spatial_stings: undefined,
    ambience_layers: [{ asset_id: 2, volume: 0.4, enabled: 1 }]
  })
  expect(scene).toMatchObject({ use_music_stems: 0, music_stems: [], replaces_mythos_layers: 0, sting_mythos_scale: 0, spatial_stings: 0, ambience_layers: [{ levels_mask: 7 }] })
})

it('refuses a continuous scene that makes no sense', () => {
  connection.db.exec(`
    INSERT INTO assets (id, title, type) VALUES (3, 'Valsa', 'music');
    INSERT INTO investigations (id, title, type) VALUES (2, 'B', 'campaign');
    INSERT INTO playlists (id, investigation_id, name) VALUES (7, 2, 'De outra');
  `)
  const layer = { asset_id: 2, volume: 0.4, enabled: 1 }
  const stems = (...music_stems: object[]) => ({ use_music_stems: 1, music_stems })
  for (const [name, change] of [
    ['kind', { kind: 'x' }], ['music_mode', { music_mode: 'loud' }], ['music_volume', { music_volume: 1.5 }], ['mythos_level', { mythos_level: 4 }],
    ['sting_max_interval_s', { sting_min_interval_s: 30 }], ['sting_min_interval_s', { sting_min_interval_s: 0 }], ['crossfade_ms', { crossfade_ms: 60_000 }],
    ['volume', { ambience_layers: [{ ...layer, volume: 2 }] }], ['repeat', { ambience_layers: [layer, layer] }], ['enabled', { stings: [{ ...layer, enabled: true }] }],
    ...[0, 8, 1.5, '7', null].map((levels_mask) => ['levels_mask', { ambience_layers: [{ ...layer, levels_mask }] }] as const),
    ['up to 8', stems(...Array(9).fill(layer))], ['repeat', stems(layer, layer)], ['levels_mask', stems({ ...layer, levels_mask: 9 })], ['music_stems', { use_music_stems: 1, music_stems: 'x' }],
    ['use_music_stems', { use_music_stems: true }], ['replaces_mythos_layers', { replaces_mythos_layers: 2 }], ['sting_mythos_scale', { sting_mythos_scale: 'x' }], ['spatial_stings', { spatial_stings: true }],
    ['up to 12', { ambience_layers: Array(13).fill(layer) }], ['same investigation', { music_mode: 'playlist', playlist_id: 7 }], ['notes', { notes: 'x'.repeat(301) }]
  ] as const) expect(() => createAtmosphere(change), name).toThrow(name)
  expect(read()).toEqual([])
})

it('orders, hides and copies the scenes', () => {
  const ids = [create(), create(), create()].map(({ id }) => id)
  invoke('scene:reorder', 1, [ids[2], ids[0], ids[1]])
  expect(read().map(({ id }) => id)).toEqual([ids[2], ids[0], ids[1]])
  for (const wrong of [[ids[0]], [...ids, 99], [ids[0], ids[1], 99]]) expect(() => invoke('scene:reorder', 1, wrong)).toThrow('does not match')
  invoke('scene:setShowInLive', ids[2], false)
  const copy = invoke('scene:duplicate', ids[2]) as SequentialScene
  expect(copy).toMatchObject({ name: 'A porta (cópia)', show_in_live: 0, position: 3, steps: STEPS })
  expect(() => invoke('scene:setShowInLive', ids[2], 1)).toThrow('isShown')
  for (const channel of ['scene:duplicate', 'scene:delete']) expect(() => invoke(channel, 99)).toThrow('not found')
})

it('keeps the cues and the steps that go to a continuous scene, which leave with it', () => {
  const continuous = (investigation_id: number) => connection.db
    .prepare("INSERT INTO scenes (investigation_id, name, kind) VALUES (?, 'Cais', 'continuous')").run(investigation_id).lastInsertRowid as number
  connection.db.exec("INSERT INTO investigations (id, title, type) VALUES (2, 'B', 'campaign')")
  const [target, elsewhere] = [continuous(1), continuous(2)]
  const step = (scene_id: unknown) => ({ delay_ms: 500, kind: 'atmosphere', scene_id })
  const scene = create([{ delay_ms: 900, kind: 'cue', asset_id: 1 }, step(target)])
  expect(scene.steps).toEqual([{ delay_ms: 0, kind: 'cue' }, { delay_ms: 500, kind: 'atmosphere', scene_id: target }])
  expect((invoke('scene:duplicate', scene.id) as SequentialScene).steps).toEqual(scene.steps)
  for (const id of [elsewhere, scene.id, '1', undefined]) expect(() => create([step(id)]), String(id)).toThrow('scene_id')
  expect(() => create([step(99)])).toThrow('not found')
  // A continuous scene cannot become a sequence that goes to itself
  expect(() => invoke('scene:update', target, { name: 'Cais', steps: [step(target)] })).toThrow('scene_id')
  invoke('scene:delete', target)
  expect(read()[0].steps).toEqual([{ delay_ms: 0, kind: 'cue' }])
})
