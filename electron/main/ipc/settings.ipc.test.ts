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
  expect(invoke('settings:get')).toEqual({ motion: 'auto' })
})

it('keeps the last choice', () => {
  invoke('settings:update', { motion: 'full' })
  invoke('settings:update', { motion: 'reduced' })
  invoke('settings:update', {})
  expect(invoke('settings:get')).toEqual({ motion: 'reduced' })
})

it('rejects unknown values and ignores one already stored', () => {
  expect(() => invoke('settings:update', { motion: 'fast' })).toThrow('motion')
  expect(() => invoke('settings:update', null)).toThrow('settings')
  connection.db.prepare("INSERT INTO settings (key, value) VALUES ('motion', 'fast')").run()
  expect(invoke('settings:get')).toEqual({ motion: 'auto' })
})
