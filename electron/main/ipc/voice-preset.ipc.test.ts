import Database from 'better-sqlite3'
import { beforeEach, expect, it, vi } from 'vitest'
import { runMigrations } from '../../services/db/migrations/index.js'
import { VOICE_PARAM_IDS, VOICE_PARAM_RANGES } from '../../../src/shared/voice-presets.js'
import type { CustomVoiceData, CustomVoicePreset } from '../../../src/shared/voice-presets.js'

type Handler = (event: unknown, ...args: unknown[]) => unknown
const { handlers, connection } = vi.hoisted(() => ({
  handlers: new Map<string, Handler>(),
  connection: {} as { db: Database.Database }
}))
vi.mock('electron', () => ({
  ipcMain: { handle: (channel: string, handler: Handler) => handlers.set(channel, handler) }
}))
vi.mock('../../services/db/connection.js', () => ({ getDb: () => connection.db }))

const { registerVoicePresetHandlers } = await import('./voice-preset.ipc.js')
registerVoicePresetHandlers()
const invoke = (channel: string, ...args: unknown[]) => handlers.get(channel)!({}, ...args)
const getAll = () => invoke('voicePreset:getAll') as CustomVoicePreset[]
const create = (change: object = {}) => invoke('voicePreset:create', { ...VOICE, ...change }) as CustomVoicePreset

const neutral = Object.fromEntries(VOICE_PARAM_IDS.map((id) => [id, VOICE_PARAM_RANGES[id].neutral]))
const VOICE = {
  ...neutral, name: 'Coisa no poço', pitch_semitones: -7, echo_delay_ms: 120, quick_knobs: ['pitch_semitones', 'reverb_mix']
} as CustomVoiceData

beforeEach(() => {
  connection.db = new Database(':memory:')
  runMigrations(connection.db)
})

it('starts empty: the native voices are not in the database', () => {
  expect(getAll()).toEqual([])
})

it('saves every field, and changes only what was sent', () => {
  const voice = create({ name: '  Coisa no poço ' })
  expect(voice).toMatchObject({ ...VOICE, is_builtin: 0, created_at: expect.any(String) })
  const next = invoke('voicePreset:update', voice.id, { eq_low_db: 3, quick_knobs: ['eq_low_db', 'bubble_rate', 'output_gain'] })
  expect(next).toEqual({ ...voice, eq_low_db: 3, quick_knobs: ['eq_low_db', 'bubble_rate', 'output_gain'], updated_at: expect.any(String) })
  expect(getAll()).toEqual([next])
})

it('reads the other voices when one row is damaged, and lets it be deleted', () => {
  const broken = create()
  const whole = create({ name: 'Outra' })
  connection.db.prepare("UPDATE voice_presets SET quick_knobs = '[broken' WHERE id = ?").run(broken.id)
  expect(getAll()).toEqual([{ ...broken, quick_knobs: [] }, whole])
  invoke('voicePreset:delete', broken.id)
  expect(getAll()).toEqual([whole])
})

it('accepts both ends of each range, and nothing past them', () => {
  const { id } = create()
  for (const param of VOICE_PARAM_IDS) {
    const { min, max } = VOICE_PARAM_RANGES[param]
    for (const value of [min, max]) expect(invoke('voicePreset:update', id, { [param]: value })).toMatchObject({ [param]: value })
    for (const value of [min - 0.1, max + 0.1, NaN, '1', null]) {
      expect(() => invoke('voicePreset:update', id, { [param]: value }), param).toThrow(param)
    }
  }
})

it('refuses an incomplete voice, a bad name and bad knobs', () => {
  for (const [change, message] of [
    [{ name: ' ' }, 'name'], [{ name: 'x'.repeat(61) }, 'name'], [{ reverb_mix: undefined }, 'reverb_mix'],
    [{ quick_knobs: ['reverb_mix'] }, 'quick_knobs'], [{ quick_knobs: ['reverb_mix', 'reverb_mix'] }, 'quick_knobs'],
    [{ quick_knobs: ['reverb_mix', 'name'] }, 'quick_knobs'], [{ quick_knobs: 'ab' }, 'quick_knobs'],
    [{ quick_knobs: VOICE_PARAM_IDS.slice(0, 4) }, 'quick_knobs']
  ] as const) {
    expect(() => create(change), JSON.stringify(change)).toThrow(message)
  }
  expect(() => invoke('voicePreset:create', null)).toThrow('object')
  expect(getAll()).toEqual([])
})

it('ignores fields that the caller cannot set', () => {
  expect(create({ id: 50, is_builtin: 1, "name = 'x' --": 1 })).toMatchObject({ id: 1, is_builtin: 0 })
})

it('deletes one voice, and reports one that does not exist', () => {
  const [first, second] = [create(), create()]
  invoke('voicePreset:delete', first.id)
  expect(getAll().map(({ id }) => id)).toEqual([second.id])
  expect(() => invoke('voicePreset:delete', first.id)).toThrow('not found')
  expect(() => invoke('voicePreset:update', first.id, { name: 'x' })).toThrow('not found')
  for (const id of ['1', 0, null]) expect(() => invoke('voicePreset:delete', id)).toThrow('id')
})
