import Database from 'better-sqlite3'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { runMigrations } from '../../services/db/migrations/index.js'
import type { InvestigationSummary } from '../../../src/shared/types/investigation.types.js'

type Handler = (event: unknown, ...args: unknown[]) => unknown
const { handlers, connection } = vi.hoisted(() => ({
  handlers: new Map<string, Handler>(),
  connection: {} as { db: Database.Database }
}))

vi.mock('electron', () => ({
  ipcMain: { handle: (channel: string, handler: Handler) => handlers.set(channel, handler) }
}))
vi.mock('../../services/db/connection.js', () => ({ getDb: () => connection.db }))

const { registerInvestigationHandlers } = await import('./investigation.ipc.js')
const { registerInvestigatorHandlers } = await import('./investigator.ipc.js')
const { registerSessionLogHandlers } = await import('./session-log.ipc.js')
const { registerLibraryHandlers } = await import('./library.ipc.js')
registerInvestigationHandlers()
registerInvestigatorHandlers()
registerSessionLogHandlers()
registerLibraryHandlers()

const invoke = (channel: string, ...args: unknown[]) => handlers.get(channel)!({}, ...args)
const getAll = () => invoke('investigation:getAll') as InvestigationSummary[]
const create = (title = 'A Assombração') =>
  invoke('investigation:create', { title, type: 'oneshot', notes: '' }) as InvestigationSummary

const addInvestigator = (investigation_id: number, sanity: number, status = 'alive') =>
  invoke('investigator:create', {
    investigation_id, player_name: 'J', character_name: 'P', status,
    mind: { sanity, mythos: 0, dayStart: sanity, dayLoss: 0, phase: { name: sanity === 0 ? 'permanent' : 'sane' } }
  })

beforeEach(() => {
  connection.db = new Database(':memory:')
  connection.db.pragma('foreign_keys = ON')
  runMigrations(connection.db)
})

describe('investigation channels', () => {
  it('creates with trimmed text and no invented totals', () => {
    invoke('investigation:create', { title: '  Máscaras  ', type: 'campaign', notes: ' Nova York, 1925 ' })
    expect(getAll()).toMatchObject([
      {
        title: 'Máscaras', type: 'campaign', notes: 'Nova York, 1925', archived: 0,
        investigator_count: 0, average_sanity: null, lowest_sanity: null, event_count: 0
      }
    ])
  })

  it('rejects invalid values', () => {
    const { id } = create()
    expect(() => invoke('investigation:create', { title: '   ', type: 'oneshot', notes: '' })).toThrow('title')
    expect(() => invoke('investigation:create', { title: 'x', type: 'saga', notes: '' })).toThrow('type')
    expect(() => invoke('investigation:update', id, { notes: 'x'.repeat(501) })).toThrow('notes')
    expect(() => invoke('investigation:setArchived', id, 1)).toThrow('archived')
    expect(() => invoke('investigation:delete', '1 OR 1=1')).toThrow('id')
  })

  it('changes only the fields that were sent and can clear the notes', () => {
    const { id } = invoke('investigation:create', { title: 'A', type: 'campaign', notes: 'n' }) as InvestigationSummary
    invoke('investigation:update', id, { title: 'B' })
    expect(getAll()).toMatchObject([{ title: 'B', type: 'campaign', notes: 'n' }])
    invoke('investigation:update', id, { notes: '' })
    expect(getAll()).toMatchObject([{ title: 'B', notes: '' }])
  })

  it('archives and restores, and keeps archived ones in the list', () => {
    const { id } = create()
    invoke('investigation:setArchived', id, true)
    expect(getAll()).toMatchObject([{ archived: 1 }])
    invoke('investigation:setArchived', id, false)
    expect(getAll()).toMatchObject([{ archived: 0 }])
  })

  it('counts playlists without mixing them with the investigators', () => {
    const { id } = create()
    for (const name of ['Rua', 'Porão']) invoke('playlist:create', { investigation_id: id, name, mode: 'loop' })
    for (const sanity of [40, 50, 60]) addInvestigator(id, sanity)
    expect(getAll()).toMatchObject([{ playlist_count: 2, investigator_count: 3, average_sanity: 50 }])
    invoke('investigation:delete', id)
    expect(invoke('playlist:getByInvestigation', id)).toEqual([])
  })

  it('summarizes investigators and leaves the dead out of the sanity', () => {
    const { id } = create()
    const add = (sanity: number, status: string) => addInvestigator(id, sanity, status)
    add(60, 'alive')
    add(31, 'insane')
    add(0, 'dead')
    invoke('session:log', [
      { investigation_id: id, event_type: 'session_start', payload_json: null, timestamp: '2026-12-22T20:00:00.000Z' },
      { investigation_id: id, event_type: 'session_end', payload_json: null, timestamp: '2026-12-22T20:00:00.000Z' }
    ])
    expect(getAll()).toMatchObject([
      { investigator_count: 3, insane_count: 1, dead_count: 1, average_sanity: 46, lowest_sanity: 31, event_count: 2 }
    ])
  })

  it('deletes only the chosen one, with its related rows', () => {
    const kept = create('Fica')
    const { id } = create('Sai')
    addInvestigator(id, 50)
    invoke('session:log', [{ investigation_id: id, event_type: 'session_start', payload_json: null, timestamp: '2026-12-22T20:00:00.000Z' }])
    invoke('investigation:delete', id)
    expect(getAll().map((item) => item.id)).toEqual([kept.id])
    expect(invoke('investigator:getByInvestigation', id)).toEqual([])
    expect(invoke('session:getLog', id)).toEqual([])
  })

  it('reports an investigation that no longer exists', () => {
    expect(() => invoke('investigation:update', 99, { title: 'x' })).toThrow('not found')
    expect(() => invoke('investigation:setArchived', 99, true)).toThrow('not found')
    expect(() => invoke('investigation:delete', 99)).toThrow('not found')
  })
})
