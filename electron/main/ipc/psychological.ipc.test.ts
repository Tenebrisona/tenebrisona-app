import Database from 'better-sqlite3'
import { beforeEach, expect, it, vi } from 'vitest'
import { runMigrations } from '../../services/db/migrations/index.js'
import { defaultBoutEffect, MAX_STINGERS_PER_POOL } from '../../../src/shared/psychological.js'
import type { PsychologicalConfig, Stinger } from '../../../src/shared/psychological.js'
import { BOUT_KINDS } from '../../../src/shared/types/sanity.types.js'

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
const { registerPsychologicalHandlers } = await import('./psychological.ipc.js')
registerPsychologicalHandlers()
const invoke = (name: string, ...args: unknown[]) => handlers.get(`psychological:${name}`)!({}, ...args)
const getAll = () => invoke('getAll') as PsychologicalConfig
const add = (pool: unknown, asset: unknown) => invoke('addStinger', pool, asset) as Stinger
const newAsset = () => AssetRepo.create({ title: 'Grito', type: 'sfx', file_path: null }).id
const DEFAULTS = { bouts: BOUT_KINDS.map(defaultBoutEffect), stingers: [] }

beforeEach(() => {
  connection.db = new Database(':memory:')
  connection.db.pragma('foreign_keys = ON')
  runMigrations(connection.db)
})

it('starts with the ten bouts at their defaults and empty pools', () => {
  expect(getAll()).toEqual(DEFAULTS)
  expect(getAll().bouts).toHaveLength(10)
})

it('changes only what was sent of a bout', () => {
  invoke('updateBout', 'phobia', { level: 0.2, spatial_path: 'overhead', rhythm: 'fading', first_wait_s: 3 })
  expect(invoke('updateBout', 'phobia', { min_interval_s: 8, max_interval_s: 20 }))
    .toEqual({ ...defaultBoutEffect('phobia'), level: 0.2, spatial_path: 'overhead', rhythm: 'fading', first_wait_s: 3, min_interval_s: 8, max_interval_s: 20 })
  expect(getAll().bouts.filter(({ kind }) => kind !== 'phobia')).toEqual(DEFAULTS.bouts.filter(({ kind }) => kind !== 'phobia'))
})

it('refuses what is out of range or unknown', () => {
  for (const [kind, data, message] of [
    ['loss_minor', {}, 'kind'], ['x', {}, 'kind'], ['phobia', null, 'object'], ['phobia', { level: 1.1 }, 'level'], ['phobia', { cutoff_hz: '900' }, 'cutoff_hz'], ['phobia', { spatial_path: 'x' }, 'spatial_path'], ['phobia', { rhythm: 'x' }, 'rhythm'], ['phobia', { first_wait_s: 61 }, 'first_wait_s'],
    ['phobia', { min_interval_s: 8 }, 'max_interval_s'], ['phobia', { min_interval_s: 20, max_interval_s: 8 }, 'below'], ['phobia', { min_interval_s: 1, max_interval_s: 8 }, 'min_interval_s']
  ] as const) expect(() => invoke('updateBout', kind, data), JSON.stringify([kind, data])).toThrow(message)
  const asset = newAsset()
  for (const pool of ['x', null, 'constructor']) expect(() => add(pool, asset)).toThrow('pool_id')
  expect(() => add('phobia', 99)).toThrow('not found')
  expect(() => add('phobia', '1')).toThrow('asset_id')
  const { id } = add('phobia', asset)
  for (const data of [{ moment: 'x' }, { volume: 2.1 }, { enabled: 1 }, []]) expect(() => invoke('updateStinger', id, data)).toThrow()
  expect(() => invoke('updateStinger', 99, {})).toThrow('not found')
})

it('keeps several files in a pool, each one once', () => {
  const [a, b] = [newAsset(), newAsset()]
  const first = add('faint', a)
  expect(first).toEqual({ id: first.id, pool_id: 'faint', asset_id: a, enabled: true, volume: 1, moment: 'any' })
  expect(add('faint', a)).toEqual(first)
  add('faint', b)
  add('loss_major', a)
  expect(invoke('updateStinger', first.id, { enabled: false })).toEqual({ ...first, enabled: false })
  expect(invoke('updateStinger', first.id, { volume: 0.5 })).toEqual({ ...first, enabled: false, volume: 0.5 })
  expect(invoke('updateStinger', first.id, { moment: 'after' })).toEqual({ ...first, enabled: false, volume: 0.5, moment: 'after' })
  expect(getAll().stingers.map(({ pool_id, asset_id }) => [pool_id, asset_id])).toEqual([['faint', a], ['faint', b], ['loss_major', a]])
  invoke('removeStinger', first.id)
  AssetRepo.remove(b)
  expect(getAll().stingers.map(({ pool_id }) => pool_id)).toEqual(['loss_major'])
})

it('has a limit of files for each pool', () => {
  const assets = Array.from({ length: MAX_STINGERS_PER_POOL + 1 }, newAsset)
  const last = assets.pop()
  for (const asset of assets) add('mania', asset)
  expect(() => add('mania', last)).toThrow(String(MAX_STINGERS_PER_POOL))
  expect(add('mania', assets[0]).asset_id).toBe(assets[0])
  add('flee', last)
})

it('resets one pool or all, and keeps the files', () => {
  const asset = newAsset()
  for (const pool of ['mania', 'flee', 'loss_minor']) add(pool, asset)
  invoke('updateBout', 'mania', { level: 0 })
  invoke('updateBout', 'flee', { level: 0 })
  const left = invoke('reset', 'mania') as PsychologicalConfig
  expect(left.stingers.map(({ pool_id }) => pool_id)).toEqual(['flee', 'loss_minor'])
  expect(left.bouts.filter(({ level }) => level === 0).map(({ kind }) => kind)).toEqual(['flee'])
  expect(() => invoke('reset', undefined)).toThrow('pool_id')
  expect(invoke('reset', 'all')).toEqual(DEFAULTS)
  expect(AssetRepo.getAll()).toHaveLength(1)
})

it('ignores what is stored and is no longer valid', () => {
  connection.db.exec("INSERT INTO bout_effect_configs (kind, level, cutoff_hz, distortion, min_interval_s, max_interval_s) VALUES ('phobia', 9, 1, 9, 60, 10), ('old', 1, 1, 1, 1, 1)")
  newAsset()
  connection.db.exec("INSERT INTO psychological_stingers (pool_id, asset_id) VALUES ('old', 1)")
  expect(getAll()).toEqual({ ...DEFAULTS, bouts: DEFAULTS.bouts.map((bout) => (bout.kind === 'phobia' ? { ...bout, min_interval_s: 60, max_interval_s: 60 } : bout)) })
})
