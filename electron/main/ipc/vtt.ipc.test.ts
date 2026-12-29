import { mkdirSync, mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { createServer } from 'node:http'
import type { AddressInfo } from 'node:net'
import Database from 'better-sqlite3'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { VttBridgeStatus } from '../../../src/shared/types/vtt.types.js'
import { runMigrations } from '../../services/db/migrations/index.js'

type Handler = (event: unknown, ...args: unknown[]) => unknown
const { handlers, connection, clipboard, sent, chosen, quit } = vi.hoisted(() => ({
  handlers: new Map<string, Handler>(),
  connection: {} as { db: Database.Database },
  clipboard: { text: '' },
  sent: [] as unknown[][],
  chosen: { path: null as string | null },
  quit: { listener: () => {} }
}))
vi.mock('electron', () => ({
  app: { isPackaged: false, getVersion: () => '0.5.0', getAppPath: () => process.cwd(), once: (_name: string, listener: () => void) => { quit.listener = listener } },
  clipboard: { writeText: (text: string) => { clipboard.text = text } },
  ipcMain: { handle: (channel: string, handler: Handler) => handlers.set(channel, handler) }
}))
vi.mock('../../services/db/connection.js', () => ({ getDb: () => connection.db }))
vi.mock('../broadcast.js', () => ({ broadcast: (...args: unknown[]) => sent.push(args) }))
vi.mock('./dialogs.js', () => ({ choosePath: async () => chosen.path }))

const { parseVttLobby, parseVttState, registerVttHandlers, resumeVttBridge } = await import('./vtt.ipc.js')
registerVttHandlers()
const answers: unknown[] = []
const invoke = async (channel: string, ...args: unknown[]) => {
  const answer = await handlers.get(channel)!({}, ...args)
  answers.push(answer)
  return answer as VttBridgeStatus
}

async function freePort(): Promise<number> {
  const server = createServer()
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve))
  const { port } = server.address() as AddressInfo
  await new Promise((resolve) => server.close(resolve))
  return port
}
const statusWith = (port: number, token: string) =>
  fetch(`http://127.0.0.1:${port}/api/v1/status`, { headers: { Authorization: `Bearer ${token}` } }).then(({ status }) => status)

const SNAPSHOT = {
  investigators: [{ id: 1, externalId: null, characterName: 'Harvey', sanity: 50, maxSanity: 99, mythos: 4, dayStart: 62, dayLoss: 12, isDead: false, phase: 'bout', insanity: 'indefinite', hasScar: true, bout: { kind: 'flee', rounds: 3 }, hasWhisperListener: true }],
  groupSanity: 50, groupThreshold: 'normal', mythosLevel: 2, isVacuum: false, isPushing: true,
  chase: { isActive: true, role: 'pursue', style: 'vehicle', distance: 4, round: 99 },
  investigation: { id: 1, title: 'A Casa Corbitt' }, isLive: true, isPaused: false,
  scenes: [{ id: 7, name: 'O Porão', kind: 'continuous', isActive: true, hasStings: true }],
  playlists: [{ id: 2, name: 'Tensão', isPlaying: true, currentTrack: 'Passos' }, { id: 3, name: 'Calma', isPlaying: false, currentTrack: null }],
  loops: [{ id: 5, title: 'Chuva', type: 'ambience', isPlaying: true, volume: 0.4 }],
  effects: [{ id: 6, title: 'Grito', type: 'sfx', isPlaying: false }],
  submix: { master: 0.8, music: 1, ambience: 0.5, sfx: 0, musicMuted: true, ambienceMuted: false, sfxMuted: false, dialogueMode: true }
}

beforeEach(() => {
  connection.db = new Database(':memory:')
  runMigrations(connection.db)
  answers.length = 0
  sent.length = 0
})
afterEach(async () => { await invoke('vtt:configure', { enabled: false }) })

describe('the bridge', () => {
  it('starts off, and opens only when the Keeper turns it on', async () => {
    expect(await invoke('vtt:getStatus')).toEqual({ state: 'off', port: 6768, failure: null, clients: [], hasOutdatedModule: false })
    const port = await freePort()
    expect(await invoke('vtt:configure', { port })).toMatchObject({ state: 'off', port })
    expect(await invoke('vtt:configure', { enabled: true })).toMatchObject({ state: 'waiting', port })
    expect(await invoke('vtt:configure', { enabled: false })).toMatchObject({ state: 'off', port })
    await resumeVttBridge()
    expect(await invoke('vtt:getStatus')).toMatchObject({ state: 'off' })
  })

  it('gives the token only to the clipboard, and changing it drops the old one', async () => {
    const port = await freePort()
    await invoke('vtt:configure', { enabled: true, port })
    await invoke('vtt:copyToken')
    const old = clipboard.text
    expect(await statusWith(port, old)).toBe(200)
    expect(await invoke('vtt:rotateToken')).toMatchObject({ state: 'waiting', port })
    const { text } = clipboard
    expect(text).not.toBe(old)
    expect(await statusWith(port, old)).toBe(401)
    expect(await statusWith(port, text)).toBe(200)
    const visible = JSON.stringify([answers, sent])
    for (const token of [old, text]) expect(visible).not.toContain(token)
  })

  it('refuses invalid changes, and keeps nothing of them', async () => {
    for (const change of [null, { enabled: 'yes' }, { port: 80 }, { port: '6768' }, { port: 70_000 }, { autoCombatMythos: 1 }, { autoChase: 'no' }]) {
      await expect(invoke('vtt:configure', change)).rejects.toThrow(TypeError)
    }
    expect(await invoke('vtt:getStatus')).toMatchObject({ state: 'off', port: 6768 })
  })
})

describe('the state for the tabletop', () => {
  it('keeps only the fields of the contract', () => {
    expect(parseVttState({ ...SNAPSHOT, secret: 1, chase: { ...SNAPSHOT.chase, memory: {} }, investigators: [{ ...SNAPSHOT.investigators[0], player_name: 'Ana' }], scenes: [{ ...SNAPSHOT.scenes[0], notes: 'x' }], effects: [{ ...SNAPSHOT.effects[0], file_path: 'C:/x' }], submix: { ...SNAPSHOT.submix, voice: 1 } })).toEqual(SNAPSHOT)
    expect(parseVttState(null)).toBeNull()
  })

  it('refuses what is not a state', async () => {
    const chases = [{ isActive: 1 }, { role: 'x' }, { style: 'x' }, { distance: 0 }, { distance: 6 }, { round: -1 }, { round: 100 }, { round: 1.5 }]
      .map((change) => ({ chase: { ...SNAPSHOT.chase, ...change } }))
    for (const change of [
      { mythosLevel: 4 }, { groupThreshold: 'x' }, { isVacuum: 1 }, { investigators: {} }, { groupSanity: 100 }, { chase: undefined }, ...chases, { scenes: undefined },
      ...[{ id: 0 }, { name: '' }, { kind: 'x' }, { isActive: 1 }, { hasStings: undefined }].map((scene) => ({ scenes: [{ ...SNAPSHOT.scenes[0], ...scene }] })),
      ...[{ dayLoss: -1 }, { insanity: 'x' }, { hasScar: 0 }, { bout: { kind: 'x', rounds: 1 } }, { bout: { kind: 'flee', rounds: 0 } }, { hasWhisperListener: null }]
        .map((person) => ({ investigators: [{ ...SNAPSHOT.investigators[0], ...person }] })),
      { investigation: null }, { investigation: { id: 1 } }, { isPaused: 'no' }, { playlists: [{ id: 2, name: 'x', isPlaying: true }] },
      { loops: [{ ...SNAPSHOT.loops[0], volume: 1.1 }] }, { loops: [{ ...SNAPSHOT.loops[0], type: 'sfx' }] }, { effects: [{ ...SNAPSHOT.effects[0], type: 'music' }] },
      { submix: { ...SNAPSHOT.submix, sfx: NaN } }, { submix: { ...SNAPSHOT.submix, sfxMuted: 0 } }, { effects: Array.from({ length: 1001 }, () => SNAPSHOT.effects[0]) }
    ]) {
      await expect(invoke('vtt:publishState', { ...SNAPSHOT, ...change })).rejects.toThrow(TypeError)
    }
  })
})

describe('the investigations for the tabletop', () => {
  const lobby = { activeInvestigation: null, investigations: [{ id: 4, title: 'O Horror', type: 'campaign' }] }

  it('keeps only the fields of the contract, and refuses the rest', async () => {
    expect(parseVttLobby({ ...lobby, x: 1, investigations: [{ ...lobby.investigations[0], notes: 'secret' }] })).toEqual(lobby)
    expect(parseVttLobby({ ...lobby, activeInvestigation: { id: 4, title: 'O Horror', notes: 'secret' } }).activeInvestigation).toEqual({ id: 4, title: 'O Horror' })
    await invoke('vtt:publishLobby', lobby)
    for (const change of [{ activeInvestigation: undefined }, { activeInvestigation: { id: 4 } }, { investigations: {} }, { investigations: [{ id: 4, title: 'x', type: 'x' }] }]) {
      await expect(invoke('vtt:publishLobby', { ...lobby, ...change })).rejects.toThrow(TypeError)
    }
  })
})

describe('the module for Foundry VTT', () => {
  it('goes to the chosen folder, and never over another thing', async () => {
    const parent = mkdtempSync(join(tmpdir(), 'tenebrisona-module-'))
    chosen.path = null
    expect(await invoke('vtt:exportModule')).toEqual({ status: 'canceled' })
    chosen.path = parent
    expect(await invoke('vtt:exportModule')).toEqual({ status: 'exported', folder: join(parent, 'tenebrisona-vtt') })
    rmSync(join(parent, 'tenebrisona-vtt'), { recursive: true })
    mkdirSync(join(parent, 'tenebrisona-vtt'))
    expect(await invoke('vtt:exportModule')).toMatchObject({ status: 'refused' })
    rmSync(parent, { recursive: true })
  })
})
