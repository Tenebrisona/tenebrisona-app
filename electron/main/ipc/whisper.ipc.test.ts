import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import Database from 'better-sqlite3'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { WhisperServerStatus } from '../../../src/shared/types/whisper.types.js'
import { runMigrations } from '../../services/db/migrations/index.js'

type Handler = (event: unknown, ...args: unknown[]) => unknown
const { handlers, connection, clipboard, sent, electronApp } = vi.hoisted(() => ({
  handlers: new Map<string, Handler>(),
  connection: {} as { db: Database.Database },
  clipboard: { text: '' },
  sent: [] as unknown[][],
  electronApp: { isPackaged: false, once: () => {}, getAppPath: () => 'app' }
}))
vi.mock('electron', () => ({
  app: electronApp,
  clipboard: { writeText: (text: string) => { clipboard.text = text } },
  ipcMain: { handle: (channel: string, handler: Handler) => handlers.set(channel, handler) }
}))
vi.mock('../../services/db/connection.js', () => ({ getDb: () => connection.db }))
vi.mock('../broadcast.js', () => ({ broadcast: (...args: unknown[]) => sent.push(args) }))

const { registerWhisperHandlers, syncWhisperSeats } = await import('./whisper.ipc.js')
const { findWhisperSound, parseWhisperCue } = await import('./whisper-cue.js')
const { parsePhoneSheets } = await import('./whisper-sheet.js')
registerWhisperHandlers()
const invoke = async (channel: string, ...args: unknown[]) => await handlers.get(channel)!({}, ...args) as WhisperServerStatus

beforeEach(() => {
  vi.stubEnv('TENEBRISONA_WHISPER_ADDRESS', '127.0.0.1')
  connection.db = new Database(':memory:')
  runMigrations(connection.db)
  connection.db.exec(`
    INSERT INTO investigations (title, type) VALUES ('The Haunting', 'campaign');
    INSERT INTO investigators (investigation_id, player_name, character_name) VALUES (1, 'Player A', 'Harvey'), (1, 'Player B', 'Ana')`)
})
afterEach(async () => {
  await invoke('whisper:close')
  electronApp.isPackaged = false
  vi.unstubAllEnvs()
})

describe('the room', () => {
  it('opens for an investigation, on the address of the tests', async () => {
    const status = await invoke('whisper:open', 1)
    expect(status).toMatchObject({ state: 'on', address: '127.0.0.1', seats: [{ investigatorId: 1, routingMode: 'private' }, { investigatorId: 2 }] })
    expect(sent.at(-1)).toEqual(['whisper:status', status])
    await invoke('whisper:copyLink', 2)
    expect(clipboard.text).toBe(status.seats[1].joinUrl)
    const page = await (await fetch(clipboard.text)).text()
    expect(page).toContain('Ana')
    expect(page).not.toMatch(/Harvey|Haunting|\bPlayer\b/)
  })

  it('ignores that address in the installed app', async () => {
    electronApp.isPackaged = true
    expect((await invoke('whisper:open', 1)).address).not.toBe('127.0.0.1')
  })

  it('follows the investigators', async () => {
    await invoke('whisper:open', 1)
    connection.db.exec('DELETE FROM investigators WHERE id = 1')
    syncWhisperSeats()
    expect((await invoke('whisper:getStatus')).seats.map(({ investigatorId }) => investigatorId)).toEqual([2])
    await expect(invoke('whisper:copyLink', 1)).rejects.toThrow('seat 1 not found')
  })

  it('changes a seat', async () => {
    const { seats: [before] } = await invoke('whisper:open', 1)
    expect((await invoke('whisper:setRouting', 1, 'table')).seats[0].routingMode).toBe('table')
    expect((await invoke('whisper:renewSeat', 1)).seats[0].joinUrl).not.toBe(before.joinUrl)
    expect(await invoke('whisper:send', 1, { kind: 'test' })).toEqual({ cueId: null })
  })
})

describe('the recordings for a phone', () => {
  let folder: string
  beforeEach(() => {
    folder = mkdtempSync(join(tmpdir(), 'tenebrisona-native-'))
    vi.stubEnv('TENEBRISONA_NATIVE_SOUNDS', folder)
  })
  afterEach(() => rmSync(folder, { recursive: true }))

  it('cuts the loop of a bout to the burst, with an end that fades', () => {
    writeFileSync(join(folder, 'madness.paranoia_steps.ogg'), 'x')
    expect(findWhisperSound({ kind: 'bout', bout: 'paranoia', seconds: 8 })).toMatchObject({
      filePath: join(folder, 'madness.paranoia_steps.ogg'), startMs: 0, endMs: 8000, volume: 0.88, sound: { fade_out_ms: 1400 }
    })
  })

  it('keeps the ringing low against the ear', () => {
    writeFileSync(join(folder, 'madness.sensory_tinnitus.ogg'), 'x')
    expect(findWhisperSound({ kind: 'bout', bout: 'psychosomatic_disability', seconds: 8 })?.volume).toBeLessThanOrEqual(0.7)
  })

  it('plays whole what the Keeper sends by hand', () => {
    mkdirSync(join(folder, 'phone'))
    writeFileSync(join(folder, 'phone', 'steps.ogg'), 'x')
    expect(findWhisperSound({ kind: 'synth', synth: 'steps' })).toMatchObject({ filePath: join(folder, 'phone', 'steps.ogg'), endMs: null, sound: { fade_out_ms: 0 } })
  })

  it('has none in a copy without them, and the phone makes the sound', () => {
    expect(findWhisperSound({ kind: 'bout', bout: 'mania', seconds: 8 })).toBeNull()
    expect(findWhisperSound({ kind: 'synth', synth: 'abyss' })).toBeNull()
  })
})

describe('what comes from the page of the app', () => {
  it('is checked', async () => {
    for (const [channel, ...args] of [
      ['whisper:open', 99], ['whisper:open', '1'], ['whisper:chooseAddress', 1], ['whisper:chooseAddress', 'x'.repeat(46)],
      ['whisper:setRouting', 1, 'loud'], ['whisper:renewSeat', 0], ['whisper:send', 1, null], ['whisper:stop', 1, 7]
    ] as [string, ...unknown[]][]) await expect(invoke(channel, ...args), channel).rejects.toThrow()
  })

  it('becomes a cue with only its own fields', () => {
    expect(parseWhisperCue({ kind: 'synth', synth: 'steps', filePath: '/etc/passwd' })).toEqual({ kind: 'synth', synth: 'steps' })
    expect(parseWhisperCue({ kind: 'bout', bout: 'mania', seconds: 5 })).toEqual({ kind: 'bout', bout: 'mania', seconds: 5 })
    const draw = { pitch: 1, volume: -1, pan: 0.5 }
    expect(parseWhisperCue({ kind: 'asset', assetId: 1, volume: 0.5, draw: { ...draw, speed: 9 } })).toEqual({ kind: 'asset', assetId: 1, volume: 0.5, draw })
    expect(parseWhisperCue({ kind: 'app_stinger', stingerId: 'mania_02', seconds: 6, path: '../x' })).toEqual({ kind: 'app_stinger', stingerId: 'mania_02', seconds: 6 })
    const motion = { spatial_path: 'orbit', spatial_depth: 0.5, spatial_speed: 2 }
    expect(parseWhisperCue({ kind: 'bout', bout: 'mania', seconds: 5, draw, motion: { ...motion, x: 1 } })).toEqual({ kind: 'bout', bout: 'mania', seconds: 5, draw, motion })
    expect(parseWhisperCue({ kind: 'asset', assetId: 1, motion })).toEqual({ kind: 'asset', assetId: 1, motion })
    for (const cue of [
      ...[{ ...motion, spatial_path: 'auto' }, { ...motion, spatial_speed: 4 }, { spatial_path: 'orbit' }, null].map((motion) => ({ kind: 'asset', assetId: 1, motion })),
      { kind: 'asset', assetId: 1, draw: { ...draw, pitch: 2 } }, { kind: 'asset', assetId: 1, draw: null },
      // A loss is for the whole table, and an id is never a path
      { kind: 'app_stinger', stingerId: 'loss_major_01', seconds: 6 }, { kind: 'app_stinger', stingerId: '../../secret', seconds: 6 }, { kind: 'app_stinger', stingerId: 'mania_02' }
    ]) expect(() => parseWhisperCue(cue), JSON.stringify(cue)).toThrow(TypeError)
    for (const cue of [{ kind: 'other' }, { kind: 'synth', synth: 'x' }, { kind: 'bout', bout: 'mania', seconds: 61 }, { kind: 'asset', assetId: -1 }]) {
      expect(() => parseWhisperCue(cue)).toThrow(TypeError)
    }
  })
})

it('takes a bout with one of the ten effects of the page', () => {
  const sheet = (bout: unknown) => [{
    investigatorId: 1, playerName: 'Ana', sanity: 40, maxSanity: 99, mythos: 0, threshold: 'normal', phase: 'bout', insanity: 'temporary',
    bout, vital: null, isDead: false, canLose: false, canGain: true, canEdit: true, canWrite: true
  }]
  const bout = { label: 'Paranoia', line: 'Não olhe para trás.', rounds: 4, omen: 4 }
  expect(parsePhoneSheets(sheet(bout))[0].bout).toEqual(bout)
  for (const bad of [{ ...bout, omen: 0 }, { ...bout, omen: 11 }, { ...bout, omen: 1.5 }, { ...bout, line: 3 }]) {
    expect(() => parsePhoneSheets(sheet(bad))).toThrow()
  }
})
