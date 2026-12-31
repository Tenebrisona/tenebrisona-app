import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import ts from 'typescript'
import { beforeAll, describe, expect, it, vi } from 'vitest'
import type { TenebrisonaAPI } from '../../../src/shared/types/ipc.js'

const { electron } = vi.hoisted(() => ({
  electron: {
    handled: [] as string[],
    /** Channels without an answer. */
    heard: [] as string[],
    exposed: new Map<string, unknown>(),
    invoke: vi.fn(async (...args: unknown[]) => args),
    listeners: new Map<string, (...args: unknown[]) => void>(),
    send: vi.fn()
  }
}))
vi.mock('electron', () => ({
  app: { getPath: () => '', once: () => {}, on: () => {} },
  globalShortcut: {},
  ipcMain: { handle: (channel: string) => electron.handled.push(channel), on: (channel: string) => electron.heard.push(channel) }
}))
/** What the preload imports. */
const renderer = {
  contextBridge: { exposeInMainWorld: (name: string, value: unknown) => electron.exposed.set(name, value) },
  ipcRenderer: {
    invoke: electron.invoke,
    send: electron.send,
    on: (channel: string, listener: (...args: unknown[]) => void) => electron.listeners.set(channel, listener),
    off: (channel: string, listener: (...args: unknown[]) => void) => {
      if (electron.listeners.get(channel) === listener) electron.listeners.delete(channel)
    }
  },
  webUtils: { getPathForFile: () => '' }
}

let api: TenebrisonaAPI
beforeAll(async () => {
  // The same registration as the app: a module left out of it would leave its channels without an answer
  const { registerIpcHandlers } = await import('./register.js')
  registerIpcHandlers()
  // The preload is CommonJS, which Vitest does not load from TypeScript
  const source = readFileSync(join(import.meta.dirname, '../../preload/index.cts'), 'utf8')
  const { outputText } = ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } })
  new Function('require', 'exports', outputText)(() => renderer, {})
  api = electron.exposed.get('api') as TenebrisonaAPI
})

const NOT_A_CALL = ['onBeforeClose', 'onUpdateState', 'onCoverFound', 'onVttEvent', 'onVttStatus', 'onDiscordStatus', 'sendDiscordFrame', 'onWhisperStatus', 'onWhisperLost', 'onWhisperAct', 'onGlobalShortcut', 'getPathForFile']
const calls = () =>
  Object.entries(api).filter(([name]) => !NOT_A_CALL.includes(name)) as [string, (...args: unknown[]) => Promise<unknown[]>][]

it('has one handler for each channel that the preload calls, and none left over', async () => {
  const channels = await Promise.all(calls().map(async ([, call]) => (await call(1, 2))[0]))
  expect([...channels].sort()).toEqual([...electron.handled].sort())
})

it('passes every argument on, in order', async () => {
  for (const [name, call] of calls()) {
    const args = Array.from({ length: call.length }, (_, i) => ({ argument: i }))
    const [, ...sent] = await call(...args)
    expect(sent, name).toEqual(args)
  }
})

it('sends each packet of the call without waiting for an answer', () => {
  const frame = new Uint8Array([1, 2, 3])
  expect(api.sendDiscordFrame(frame)).toBeUndefined()
  expect(electron.send).toHaveBeenLastCalledWith('discord:opusFrame', frame)
  expect(electron.heard).toEqual(['discord:opusFrame'])
})

describe('onBeforeClose', () => {
  it('answers that something was not saved when the save itself breaks', async () => {
    const save = vi.fn<() => Promise<boolean>>().mockResolvedValueOnce(true).mockRejectedValueOnce(new Error('x'))
    const unsubscribe = api.onBeforeClose(save)
    for (const answer of [true, false]) {
      electron.listeners.get('app:beforeClose')!()
      await vi.waitFor(() => expect(electron.send).toHaveBeenLastCalledWith('app:closeReady', answer))
    }
    unsubscribe()
    expect(electron.listeners.size).toBe(0)
  })
})

it('tells the page of each cover that is found, without the event, until it unsubscribes', () => {
  const listener = vi.fn()
  const unsubscribe = api.onCoverFound(listener)
  const found = { asset_id: 1, cover: { cover_file: 'a.png', cover_source: 'folder', cover_credit: null } }
  electron.listeners.get('cover:found')!({ sender: 'electron' }, found)
  expect(listener.mock.calls).toEqual([[found]])
  unsubscribe()
  expect(electron.listeners.size).toBe(0)
})

it.each([
  ['onUpdateState', 'app:updateState'],
  ['onVttEvent', 'vtt:event'], ['onVttStatus', 'vtt:status'], ['onDiscordStatus', 'discord:status'], ['onWhisperStatus', 'whisper:status'], ['onWhisperLost', 'whisper:lost'], ['onWhisperAct', 'whisper:act'],
  ['onGlobalShortcut', 'shortcuts:pressed']
] as const)('gives %s only what the main process sent, until it unsubscribes', (name, channel) => {
  const listener = vi.fn()
  const unsubscribe = api[name](listener)
  electron.listeners.get(channel)!({ sender: 'electron' }, { some: 'value' })
  expect(listener.mock.calls).toEqual([[{ some: 'value' }]])
  unsubscribe()
  expect(electron.listeners.size).toBe(0)
})
