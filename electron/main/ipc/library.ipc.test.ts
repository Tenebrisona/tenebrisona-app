import Database from 'better-sqlite3'
import { beforeEach, describe, expect, it, vi } from 'vitest'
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

const { AssetRepo } = await import('../../services/db/repositories/asset.repo.js')
const { registerLibraryHandlers } = await import('./library.ipc.js')
const { registerSessionLogHandlers } = await import('./session-log.ipc.js')
const { registerInvestigationHandlers } = await import('./investigation.ipc.js')
registerLibraryHandlers()
registerSessionLogHandlers()
registerInvestigationHandlers()

const invoke = (channel: string, ...args: unknown[]) => handlers.get(channel)!({}, ...args)

beforeEach(() => {
  connection.db = new Database(':memory:')
  connection.db.pragma('foreign_keys = ON')
  runMigrations(connection.db)
})

describe('asset channels', () => {
  const create = () => AssetRepo.create({ title: 'Chuva', type: 'ambience', file_path: '/sons/chuva.mp3' })

  it('changes only the fields that were sent, including volume zero', () => {
    const { id } = create()
    invoke('asset:update', id, { volume: 0 })
    expect(AssetRepo.getById(id)).toMatchObject({ title: 'Chuva', type: 'ambience', volume: 0 })
  })

  it('ignores the file path and SQL sent as a column name', () => {
    const { id } = create()
    invoke('asset:update', id, { file_path: '/etc/passwd', "title = 'x' --": 1 })
    expect(AssetRepo.getById(id)).toMatchObject({ title: 'Chuva', file_path: '/sons/chuva.mp3' })
  })

  it('rejects invalid values', () => {
    const { id } = create()
    expect(() => invoke('asset:update', id, { volume: 5 })).toThrow('volume')
    expect(() => invoke('asset:update', id, { volume: NaN })).toThrow('volume')
    expect(() => invoke('asset:update', id, { type: 'video' })).toThrow('type')
    expect(() => invoke('asset:update', '1 OR 1=1', { volume: 1 })).toThrow('id')
  })

  it('does not import a file that is not audio', async () => {
    await expect(invoke('asset:import', { title: 'x', type: 'sfx', file_path: import.meta.filename })).rejects.toThrow()
    expect(AssetRepo.getAll()).toEqual([])
  })
})

describe('session log channels', () => {
  it('saves and returns events', () => {
    const { id } = invoke('investigation:create', { title: 'A Assombração', type: 'oneshot', notes: '' }) as { id: number }
    invoke('session:log', [{ investigation_id: id, event_type: 'sfx_fired', payload_json: '{"assetId":1}' }])
    expect(invoke('session:getLog', id)).toMatchObject([{ event_type: 'sfx_fired', payload_json: '{"assetId":1}' }])
  })

  it('rejects an unknown event', () => {
    expect(() => invoke('session:log', [{ investigation_id: 1, event_type: 'x', payload_json: null }])).toThrow('event_type')
  })
})
