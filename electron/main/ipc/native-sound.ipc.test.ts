import Database from 'better-sqlite3'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { runMigrations } from '../../services/db/migrations/index.js'
import { defaultNativeSound, NATIVE_SOUND_IDS } from '../../../src/shared/native-sounds.js'
import type { NativeSoundConfig, NativeSoundId } from '../../../src/shared/native-sounds.js'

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
const { registerNativeSoundHandlers } = await import('./native-sound.ipc.js')
registerNativeSoundHandlers()

const invoke = (channel: string, ...args: unknown[]) => handlers.get(channel)!({}, ...args)
const getAll = () => invoke('nativeSound:getAll') as NativeSoundConfig[]
const get = (id: NativeSoundId) => getAll().find(({ slot_id }) => slot_id === id)!
const update = (id: unknown, data: unknown) => invoke('nativeSound:update', id, data) as NativeSoundConfig
const DEFAULTS = NATIVE_SOUND_IDS.map(defaultNativeSound)
const rows = () => connection.db.prepare('SELECT COUNT(*) FROM native_sound_configs').pluck().get()

beforeEach(() => {
  connection.db = new Database(':memory:')
  connection.db.pragma('foreign_keys = ON')
  runMigrations(connection.db)
})

describe('nativeSound:update', () => {
  it('starts with every slot at its default, without a row', () => {
    expect(getAll()).toEqual(DEFAULTS)
    expect(rows()).toBe(0)
  })

  it('changes only what was sent, and one parameter at a time', () => {
    update('mythos.level3_heartbeat', { volume: 0.5 })
    update('mythos.level3_heartbeat', { dsp_params: { bpm: 100 } })
    expect(update('mythos.level3_heartbeat', { dsp_params: { echo_seconds: 90 }, enabled: false })).toEqual({
      slot_id: 'mythos.level3_heartbeat', mode: 'synthetic', custom_asset_id: null, volume: 0.5, enabled: false,
      dsp_params: { bpm: 100, drive: 0, echo_seconds: 90 }
    })
    expect(getAll().filter(({ slot_id }) => slot_id !== 'mythos.level3_heartbeat'))
      .toEqual(DEFAULTS.filter(({ slot_id }) => slot_id !== 'mythos.level3_heartbeat'))
  })

  it('refuses unknown slots and parameters, and values out of range', () => {
    const slot = 'mythos.level2_drone'
    for (const id of ['x', '', null, 1, 'constructor']) expect(() => update(id, {})).toThrow('slot_id')
    for (const [data, message] of [
      [null, 'object'], [{ volume: 2.1 }, 'volume'], [{ volume: '1' }, 'volume'], [{ enabled: 1 }, 'enabled'], [{ mode: 'x' }, 'mode'],
      [{ custom_asset_id: '1' }, 'custom_asset_id'], [{ custom_asset_id: 99 }, 'not found'], [{ mode: 'custom' }, 'custom_asset_id'],
      [{ dsp_params: [] }, 'dsp_params'], [{ dsp_params: { bpm: 90 } }, 'no parameter'], [{ dsp_params: { echo_seconds: 0.1 } }, 'echo_seconds'],
      [{ dsp_params: { echo_seconds: 91 } }, 'echo_seconds'], [{ dsp_params: { echo_seconds: null } }, 'echo_seconds']
    ] as const) {
      expect(() => update(slot, data), JSON.stringify(data)).toThrow(message)
    }
    expect(rows()).toBe(0)
  })

  it('uses a sound of the library, and goes back to the synthesizer when it leaves', () => {
    const { id } = AssetRepo.create({ title: 'Drone', type: 'ambience', file_path: '/a.mp3' })
    expect(update('mythos.level2_drone', { mode: 'custom', custom_asset_id: id })).toMatchObject({ mode: 'custom', custom_asset_id: id })
    // Comparing with the synthesizer does not forget the sound
    update('mythos.level2_drone', { mode: 'synthetic' })
    expect(update('mythos.level2_drone', { mode: 'custom' })).toMatchObject({ mode: 'custom', custom_asset_id: id })
    AssetRepo.remove(id)
    expect(get('mythos.level2_drone')).toEqual(defaultNativeSound('mythos.level2_drone'))
    expect(() => update('mythos.level2_drone', { mode: 'custom' })).toThrow('custom_asset_id')
  })

  it('goes back to the synthesizer when the sound is taken away', () => {
    const { id } = AssetRepo.create({ title: 'Drone', type: 'ambience', file_path: '/a.mp3' })
    update('mythos.level2_drone', { mode: 'custom', custom_asset_id: id })
    update('mythos.level2_drone', { custom_asset_id: null })
    expect(connection.db.prepare('SELECT mode, custom_asset_id FROM native_sound_configs').get()).toEqual({ mode: 'synthetic', custom_asset_id: null })
  })

  it('ignores what is stored and cannot be read', () => {
    connection.db.exec(`INSERT INTO native_sound_configs (slot_id, volume, dsp_params_json) VALUES
      ('mythos.level2_drone', 9, '{broken'), ('push.fail_impact', 0.65, '{"silence_seconds":99,"x":1}'), ('old.slot', 1, 'null'), ('push.tension_loop', 1, 'null')`)
    expect(getAll()).toEqual(DEFAULTS)
  })
})

it('resets one slot or all of them, only when told which', () => {
  for (const id of ['mythos.level2_drone', 'push.fail_impact', 'push.success_chord']) update(id, { volume: 0.1 })
  invoke('nativeSound:reset', 'push.fail_impact')
  expect(rows()).toBe(2)
  for (const id of [undefined, null, 'x']) expect(() => invoke('nativeSound:reset', id)).toThrow('slot_id')
  expect(rows()).toBe(2)
  update('mythos.vacuum_hum', { volume: 0.1 })
  invoke('nativeSound:reset', ['mythos.vacuum_hum', 'push.success_chord'])
  expect(rows()).toBe(1)
  expect(() => invoke('nativeSound:reset', ['mythos.level2_drone', 'x'])).toThrow('slot_id')
  expect(rows()).toBe(1)
  expect(invoke('nativeSound:reset', 'all')).toEqual(DEFAULTS)
  expect(rows()).toBe(0)
})
