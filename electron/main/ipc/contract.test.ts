import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import ts from 'typescript'
import { beforeAll, describe, expect, it, vi } from 'vitest'
import type { TenebrisonaAPI } from '../../../src/shared/types/ipc.js'

const { electron } = vi.hoisted(() => ({
  electron: {
    handled: [] as string[],
    exposed: new Map<string, unknown>(),
    invoke: vi.fn(async (...args: unknown[]) => args),
    listeners: new Map<string, () => void>(),
    send: vi.fn()
  }
}))
vi.mock('electron', () => ({
  app: { getPath: () => '' },
  ipcMain: { handle: (channel: string) => electron.handled.push(channel) }
}))
/** What the preload imports. */
const renderer = {
  contextBridge: { exposeInMainWorld: (name: string, value: unknown) => electron.exposed.set(name, value) },
  ipcRenderer: {
    invoke: electron.invoke,
    send: electron.send,
    on: (channel: string, listener: () => void) => electron.listeners.set(channel, listener),
    off: (channel: string, listener: () => void) => {
      if (electron.listeners.get(channel) === listener) electron.listeners.delete(channel)
    }
  },
  webUtils: { getPathForFile: () => '' }
}

let api: TenebrisonaAPI
beforeAll(async () => {
  const modules = [
    await import('./audio.ipc.js'), await import('./database.ipc.js'), await import('./investigation.ipc.js'),
    await import('./investigator.ipc.js'), await import('./library.ipc.js'), await import('./library-files.ipc.js'), await import('./native-sound.ipc.js'),
    await import('./session-log.ipc.js'),
    await import('./scene.ipc.js'), await import('./settings.ipc.js'), await import('./voice-preset.ipc.js')
  ]
  for (const module of modules) {
    for (const [name, register] of Object.entries(module)) if (/^register\w+Handlers$/.test(name)) (register as () => void)()
  }
  // The preload is CommonJS, which Vitest does not load from TypeScript
  const source = readFileSync(join(import.meta.dirname, '../../preload/index.cts'), 'utf8')
  const { outputText } = ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } })
  new Function('require', 'exports', outputText)(() => renderer, {})
  api = electron.exposed.get('api') as TenebrisonaAPI
})

const NOT_A_CALL = ['onBeforeClose', 'getPathForFile']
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
