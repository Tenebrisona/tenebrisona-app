import { mkdtempSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { basename, join } from 'node:path'
import Database from 'better-sqlite3'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { runMigrations } from '../../services/db/migrations/index.js'
import type { SessionLog } from '../../../src/shared/types/investigation.types.js'

type Handler = (event: unknown, ...args: unknown[]) => unknown
const { handlers, connection, showSaveDialog } = vi.hoisted(() => ({
  handlers: new Map<string, Handler>(),
  connection: {} as { db: Database.Database },
  showSaveDialog: vi.fn()
}))

vi.mock('electron', () => ({
  app: { getPath: () => 'docs' },
  BrowserWindow: { fromWebContents: () => null },
  dialog: { showSaveDialog },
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
    for (const timestamp of [undefined, 'ontem', '2026-13-40T20:00:00.000Z', '2026-02-30T20:00:00.000Z', '2026-12-22 20:00:00']) {
      expect(() => invoke('session:log', [event(timestamp)])).toThrow('timestamp')
    }
  })

  it('refuses a batch that is not a list, is too long, or has too much text', () => {
    const now = '2026-12-22T20:00:00.000Z'
    expect(() => invoke('session:log', { 0: event(now), length: 1 })).toThrow('batch')
    expect(() => invoke('session:log', Array(501).fill(event(now)))).toThrow('batch')
    expect(() => invoke('session:log', [null])).toThrow('event')
    expect(() => invoke('session:log', [{ ...event(now), payload_json: 'x'.repeat(10_001) }])).toThrow('payload_json')
    expect(() => invoke('session:log', [{ ...event(now), payload_json: { a: 1 } }])).toThrow('payload_json')
    expect(saved()).toEqual([])
  })

  it('saves nothing when one event of the batch fails', () => {
    const now = '2026-12-22T20:00:00.000Z'
    expect(() => invoke('session:log', [event(now), event(now, 99)])).toThrow('FOREIGN KEY')
    expect(saved()).toEqual([])
  })
})

describe('export', () => {
  let dir: string
  beforeEach(() => {
    dir = mkdtempSync(join(tmpdir(), 'tenebrisona-export-'))
    return () => rmSync(dir, { recursive: true, force: true })
  })

  it('writes the whole timeline in the chosen file', async () => {
    invoke('session:log', [event('2026-12-22T20:00:00.000Z')])
    for (const [format, file] of [['json', 'a.json'], ['markdown', 'a.md']]) {
      const filePath = join(dir, file)
      showSaveDialog.mockResolvedValueOnce({ canceled: false, filePath })
      expect(await invoke('session:export', 1, format)).toBe(filePath)
    }
    expect(JSON.parse(readFileSync(join(dir, 'a.json'), 'utf8')).events).toHaveLength(1)
    expect(readFileSync(join(dir, 'a.md'), 'utf8')).toContain('Efeito: sem título')
  })

  it('exports the pauses and an undone change, with what was canceled', async () => {
    const at = (second: number) => ({ ...event(`2026-12-22T20:00:0${second}.000Z`) })
    const undone = { id: 1, timestamp: '2026-12-22T19:00:00.000Z', from: 80, to: 70 }
    invoke('session:log', [
      { ...at(1), event_type: 'session_pause' },
      { ...at(2), event_type: 'session_resume' },
      { ...at(3), event_type: 'sanity_undone', payload_json: JSON.stringify({ investigatorId: 1, name: 'Harvey', from: 70, to: 80, undone }) }
    ])
    const filePath = join(dir, 'a')
    showSaveDialog.mockResolvedValue({ canceled: false, filePath })
    await invoke('session:export', 1, 'json')
    const { events } = JSON.parse(readFileSync(filePath, 'utf8'))
    expect(events.map(({ type }: { type: string }) => type)).toEqual(['session_pause', 'session_resume', 'sanity_undone'])
    expect(events[2].payload.undone).toEqual(undone)
    await invoke('session:export', 1, 'markdown')
    expect(readFileSync(filePath, 'utf8')).toMatch(/Sessão pausada[^]*Sessão retomada[^]*Harvey desfeita \(70 → 80\)/)
  })

  it('suggests a name that Windows accepts, and does nothing when canceled', async () => {
    connection.db.prepare('UPDATE investigations SET title = ?').run('A/B: "C"?..')
    showSaveDialog.mockResolvedValueOnce({ canceled: true, filePath: '' })
    expect(await invoke('session:export', 1, 'json')).toBeNull()
    expect(basename(showSaveDialog.mock.lastCall![0].defaultPath)).toBe('Linha do tempo - A-B- -C--.json')
  })

  it('refuses other formats and investigations that do not exist', async () => {
    expect(() => invoke('session:export', 1, '../x')).toThrow('format')
    await expect(invoke('session:export', 99, 'json')).rejects.toThrow('not found')
  })

  it('reports a file that cannot be written, and a database that cannot be read', async () => {
    showSaveDialog.mockResolvedValue({ canceled: false, filePath: join(dir, 'missing', 'a.md') })
    await expect(invoke('session:export', 1, 'markdown')).rejects.toThrow('ENOENT')
    connection.db.close()
    expect(() => invoke('session:getLog', 1)).toThrow()
  })
})
