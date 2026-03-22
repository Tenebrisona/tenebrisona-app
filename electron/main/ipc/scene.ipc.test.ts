import Database from 'better-sqlite3'
import { beforeEach, expect, it, vi } from 'vitest'
import { runMigrations } from '../../services/db/migrations/index.js'
import type { Scene, SceneStep } from '../../../src/shared/types/investigation.types.js'

type Handler = (event: unknown, ...args: unknown[]) => unknown
const { handlers, connection } = vi.hoisted(() => ({
  handlers: new Map<string, Handler>(),
  connection: {} as { db: Database.Database }
}))

vi.mock('electron', () => ({
  ipcMain: { handle: (channel: string, handler: Handler) => handlers.set(channel, handler) }
}))
vi.mock('../../services/db/connection.js', () => ({ getDb: () => connection.db }))

const { registerSceneHandlers } = await import('./scene.ipc.js')
const { registerLibraryHandlers } = await import('./library.ipc.js')
const { registerInvestigationHandlers } = await import('./investigation.ipc.js')
registerSceneHandlers()
registerLibraryHandlers()
registerInvestigationHandlers()

const invoke = (channel: string, ...args: unknown[]) => handlers.get(channel)!({}, ...args)
const read = () => invoke('scene:getByInvestigation', 1) as Scene[]
const countSteps = () => connection.db.prepare('SELECT COUNT(*) FROM scene_steps').pluck().get()

const STEPS: SceneStep[] = [
  { delay_ms: 0, kind: 'stop_all' },
  { delay_ms: 2000, kind: 'effect', asset_id: 1 },
  { delay_ms: 500, kind: 'loop_start', asset_id: 2 },
  { delay_ms: 0, kind: 'level', level: 3 },
  { delay_ms: 0, kind: 'vacuum_on' }
]
const create = (steps: unknown = STEPS) =>
  invoke('scene:create', { investigation_id: 1, name: ' A porta ', steps }) as Scene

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
  expect(scene).toEqual({ id: scene.id, investigation_id: 1, name: 'A porta', steps: STEPS })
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
