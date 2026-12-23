import Database from 'better-sqlite3'
import { beforeEach, expect, it, vi } from 'vitest'
import { runMigrations } from '../../services/db/migrations/index.js'

type Handler = (event: unknown, ...args: unknown[]) => unknown
const { handlers, connection } = vi.hoisted(() => ({
  handlers: new Map<string, Handler>(),
  connection: {} as { db: Database.Database }
}))

vi.mock('electron', () => ({
  ipcMain: { handle: (channel: string, handler: Handler) => handlers.set(channel, handler) }
}))
vi.mock('../../services/db/connection.js', () => ({ getDb: () => connection.db }))

const { registerSettingsHandlers } = await import('./settings.ipc.js')
registerSettingsHandlers()
const invoke = (channel: string, ...args: unknown[]) => handlers.get(channel)!({}, ...args)

beforeEach(() => {
  connection.db = new Database(':memory:')
  runMigrations(connection.db)
})

it('follows the system until the user chooses', () => {
  expect(invoke('settings:get')).toEqual({ motion: 'auto', masterVolume: 1, voiceVolume: 1 })
})

it('keeps the general volume', () => {
  invoke('settings:update', { masterVolume: 0 })
  expect(invoke('settings:get')).toMatchObject({ masterVolume: 0 })
  for (const masterVolume of [1.01, -1, NaN, '1']) {
    expect(() => invoke('settings:update', { masterVolume })).toThrow('masterVolume')
  }
  connection.db.prepare("UPDATE settings SET value = 'loud' WHERE key = 'masterVolume'").run()
  expect(invoke('settings:get')).toMatchObject({ masterVolume: 1 })
})

it('keeps the volume of the voice, which can pass 100%', () => {
  invoke('settings:update', { voiceVolume: 2.5 })
  expect(invoke('settings:get')).toMatchObject({ masterVolume: 1, voiceVolume: 2.5 })
  for (const voiceVolume of [4.01, -1, NaN, '1']) {
    expect(() => invoke('settings:update', { voiceVolume })).toThrow('voiceVolume')
  }
})

it('keeps the last choice', () => {
  invoke('settings:update', { motion: 'full' })
  invoke('settings:update', { motion: 'reduced' })
  invoke('settings:update', {})
  expect(invoke('settings:get')).toMatchObject({ motion: 'reduced' })
})

it('rejects unknown values and ignores one already stored', () => {
  expect(() => invoke('settings:update', { motion: 'fast' })).toThrow('motion')
  expect(() => invoke('settings:update', null)).toThrow('settings')
  connection.db.prepare("INSERT INTO settings (key, value) VALUES ('motion', 'fast')").run()
  expect(invoke('settings:get')).toMatchObject({ motion: 'auto' })
})

it('changes nothing when one of the values is invalid', () => {
  invoke('settings:update', { motion: 'reduced', masterVolume: 0.5 })
  expect(() => invoke('settings:update', { motion: 'full', masterVolume: 2 })).toThrow('masterVolume')
  expect(() => invoke('settings:update', { motion: 'x', masterVolume: 1 })).toThrow('motion')
  expect(invoke('settings:get')).toEqual({ motion: 'reduced', masterVolume: 0.5, voiceVolume: 1 })
})
