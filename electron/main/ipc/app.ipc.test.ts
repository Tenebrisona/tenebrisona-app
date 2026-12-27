import { beforeEach, expect, it, vi } from 'vitest'
import packageJson from '../../../package.json' with { type: 'json' }
import { EXTERNAL_LINKS } from '../../../src/shared/external-links.js'

type Handler = (event: unknown, ...args: unknown[]) => unknown
const { handlers, electron } = vi.hoisted(() => ({
  handlers: new Map<string, Handler>(),
  electron: { openExternal: vi.fn(async () => {}), close: vi.fn(), quit: vi.fn(), root: process.cwd() }
}))
vi.mock('electron', () => ({
  app: { getVersion: () => '0.1.0', getAppPath: () => electron.root, isPackaged: false, quit: electron.quit },
  BrowserWindow: { fromWebContents: () => ({ close: electron.close }) },
  ipcMain: { handle: (channel: string, handler: Handler) => handlers.set(channel, handler) },
  net: { fetch: vi.fn() },
  shell: { openExternal: electron.openExternal }
}))
const { registerAppHandlers } = await import('./app.ipc.js')
registerAppHandlers()
const invoke = (channel: string, ...args: unknown[]) => handlers.get(channel)!({ sender: {} }, ...args)

beforeEach(() => vi.clearAllMocks())

it('opens only the links of the list', async () => {
  await invoke('app:openExternalUrl', EXTERNAL_LINKS.menuMusic)
  expect(electron.openExternal).toHaveBeenCalledExactlyOnceWith(EXTERNAL_LINKS.menuMusic)
  await expect(invoke('app:openExternalUrl', 'file:///C:/x.exe')).rejects.toThrow(TypeError)
  expect(electron.openExternal).toHaveBeenCalledOnce()
})

it('quits by closing the window, which saves first', () => {
  invoke('app:quit')
  expect(electron.close).toHaveBeenCalledOnce()
  expect(electron.quit).not.toHaveBeenCalled()
})

it('gives the version with the notes in both languages', async () => {
  const info = await invoke('app:getVersionInfo') as import('../../../src/shared/types/ipc.js').AppVersionInfo
  expect(info).toMatchObject({ version: '0.1.0', channel: 'development' })
  expect(info.changelog['pt-BR'][0].version).toBe(packageJson.version)
  expect(info.changelog['en-US'][0].version).toBe(packageJson.version)
})
