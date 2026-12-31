import { expect, it, vi } from 'vitest'

type Handler = (event: unknown, ...args: unknown[]) => Promise<unknown>
const { handlers, download } = vi.hoisted(() => ({ handlers: new Map<string, Handler>(), download: vi.fn() }))

vi.mock('electron', () => ({
  app: { on: () => {} },
  ipcMain: { handle: (channel: string, handler: Handler) => handlers.set(channel, handler) }
}))
vi.mock('../../services/downloader.service.js', () => ({ DownloaderService: { download } }))

const { registerAudioHandlers } = await import('./audio.ipc.js')
registerAudioHandlers()

it('downloads only from an address in text', async () => {
  const invoke = (value: unknown) => handlers.get('audio:download')!({}, value)
  for (const value of [undefined, null, 42, ['https://a.b'], {}, '  ']) {
    await expect(invoke(value)).rejects.toThrow(TypeError)
  }
  expect(download).not.toHaveBeenCalled()

  await invoke('https://example.com/som')
  expect(download).toHaveBeenCalledWith('https://example.com/som')
})
