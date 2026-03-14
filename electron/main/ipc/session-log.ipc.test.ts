import Database from 'better-sqlite3'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { runMigrations } from '../../services/db/migrations/index.js'
import type { SessionLog } from '../../../src/shared/types/investigation.types.js'

type Handler = (event: unknown, ...args: unknown[]) => unknown
const { handlers, connection } = vi.hoisted(() => ({
  handlers: new Map<string, Handler>(),
  connection: {} as { db: Database.Database }
}))

vi.mock('electron', () => ({
  ipcMain: { handle: (channel: string, handler: Handler) => handlers.set(channel, handler) }
}))
vi.mock('../../services/db/connection.js', () => ({ getDb: () => connection.db }))

const { registerSessionLogHandlers } = await import('./session-log.ipc.js')
registerSessionLogHandlers()

const invoke = (channel: string, ...args: unknown[]) => handlers.get(channel)!({}, ...args)
const saved = () => invoke('session:getLog', 1) as SessionLog[]
const event = (timestamp: unknown, investigation_id = 1) => ({
  investigation_id, event_type: 'sfx_fired', payload_json: null, timestamp
})

beforeEach(() => {
  connection.db = new Database(':memory:')
  connection.db.pragma('foreign_keys = ON')
  runMigrations(connection.db)
  connection.db.prepare("INSERT INTO investigations (title, type) VALUES ('A', 'oneshot')").run()
})

describe('session log channels', () => {
  it('saves the time of each event in the batch, and returns them in order', () => {
    const minutes = [7, 0, 1, 2, 3, 4, 5, 6]
    invoke('session:log', minutes.map((m) => event(`2026-12-22T20:0${m}:00.250Z`)))
    expect(saved().map((row) => row.timestamp)).toEqual(
      [...minutes].sort().map((m) => `2026-12-22 20:0${m}:00.250`)
    )
  })

  it('keeps the order of events with the same time', () => {
    const now = '2026-12-22T20:00:00.000Z'
    invoke('session:log', [{ ...event(now), event_type: 'session_start' }, { ...event(now), event_type: 'session_end' }])
    expect(saved().map((row) => row.event_type)).toEqual(['session_start', 'session_end'])
  })

  it('refuses events without a valid time', () => {
    for (const timestamp of [undefined, 'ontem', '2026-13-40T20:00:00.000Z', '2026-12-22 20:00:00']) {
      expect(() => invoke('session:log', [event(timestamp)])).toThrow('timestamp')
    }
  })

  it('saves nothing when one event of the batch fails', () => {
    const now = '2026-12-22T20:00:00.000Z'
    expect(() => invoke('session:log', [event(now), event(now, 99)])).toThrow('FOREIGN KEY')
    expect(saved()).toEqual([])
  })
})
