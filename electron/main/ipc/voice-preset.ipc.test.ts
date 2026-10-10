import Database from 'better-sqlite3'
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { basename, join } from 'node:path'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { runMigrations } from '../../services/db/migrations/index.js'
import { VOICE_PARAM_IDS, VOICE_PARAM_RANGES } from '../../../src/shared/voice-presets.js'
import type { CustomVoiceData, CustomVoicePreset } from '../../../src/shared/voice-presets.js'

type Handler = (event: unknown, ...args: unknown[]) => unknown
const { handlers, connection, showOpenDialog, showSaveDialog } = vi.hoisted(() => ({
  showOpenDialog: vi.fn(),
  showSaveDialog: vi.fn(),
  handlers: new Map<string, Handler>(),
  connection: {} as { db: Database.Database }
}))
vi.mock('electron', () => ({
  app: { getPath: () => '/docs' },
  BrowserWindow: { fromWebContents: () => null },
  dialog: { showOpenDialog, showSaveDialog },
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

describe('the file of a voice', () => {
  let file: string
  beforeEach(() => {
    const dir = mkdtempSync(join(tmpdir(), 'tenebrisona-voice-'))
    file = join(dir, 'voz.json')
    vi.spyOn(console, 'error').mockImplementation(() => {})
    showOpenDialog.mockReset().mockImplementation(async () => ({ canceled: false, filePaths: [file] }))
    showSaveDialog.mockReset().mockImplementation(async () => ({ canceled: false, filePath: file }))
    return () => {
      vi.restoreAllMocks()
      rmSync(dir, { recursive: true, force: true })
    }
  })
  const bring = () => invoke('voicePreset:import')
  const TEXTS = { npc_role: 'Dagon', campaign_hint: 'Innsmouth', acting_notes: 'Fale devagar.\nPausas.' }

  it('brings the same voice back, as a new one', async () => {
    const voice = create({ ...TEXTS, name: 'Coisa: "o poço"' })
    expect(await invoke('voicePreset:export', voice.id)).toBe(file)
    expect(basename(showSaveDialog.mock.calls[0][0].defaultPath)).toBe('Coisa- -o poço-.json')
    const saved = JSON.parse(readFileSync(file, 'utf8'))
    expect(saved).toEqual({ type: 'tenebrisona-voice', version: 1, voice: { ...VOICE, ...TEXTS, name: 'Coisa: "o poço"' } })
    expect(await bring()).toEqual({
      status: 'imported', voice: { ...voice, id: voice.id + 1, created_at: expect.any(String), updated_at: expect.any(String) }
    })
    expect(getAll()).toHaveLength(2)
  })

  it('does nothing when the Keeper gives up', async () => {
    const { id } = create()
    showSaveDialog.mockResolvedValue({ canceled: true, filePath: '' })
    showOpenDialog.mockResolvedValue({ canceled: true, filePaths: [] })
    expect(await invoke('voicePreset:export', id)).toBeNull()
    expect(await bring()).toEqual({ status: 'canceled' })
    await expect(invoke('voicePreset:export', 99)).rejects.toThrow('not found')
  })

  it('refuses what is not a voice, and what it does not know', async () => {
    const whole = { type: 'tenebrisona-voice', version: 1, voice: VOICE }
    for (const content of ['', '{', 'null', '[]', JSON.stringify(VOICE), JSON.stringify({ ...whole, type: 'x' }), JSON.stringify({ ...whole, voice: null }),
      JSON.stringify({ ...whole, voice: { ...VOICE, reverb_mix: 5 } }), JSON.stringify({ ...whole, voice: { ...VOICE, acting_notes: 'x'.repeat(1001) } }),
      JSON.stringify(whole) + ' '.repeat(64 * 1024)]) {
      writeFileSync(file, content)
      expect(await bring(), content.slice(0, 80)).toEqual({ status: 'refused', message: expect.stringContaining('não é uma voz') })
    }
    writeFileSync(file, JSON.stringify({ ...whole, version: 2 }))
    expect(await bring()).toEqual({ status: 'refused', message: expect.stringContaining('mais nova') })
    expect(getAll()).toEqual([])
    writeFileSync(file, `\uFEFF${JSON.stringify({ ...whole, voice: { ...VOICE, id: 40, is_builtin: 1, x: 1 } })}`)
    expect(await bring()).toMatchObject({ status: 'imported', voice: { ...VOICE, id: 1, is_builtin: 0, npc_role: '' } })
  })
})
