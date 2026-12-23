import { beforeEach, describe, expect, it, vi } from 'vitest'

type Handler = (event: unknown, ...args: unknown[]) => Promise<unknown>
const { handlers, download, search } = vi.hoisted(() => ({
  handlers: new Map<string, Handler>(),
  download: vi.fn(),
  search: vi.fn()
}))

vi.mock('electron', () => ({
  ipcMain: { handle: (channel: string, handler: Handler) => handlers.set(channel, handler) }
}))
vi.mock('../../services/downloader.service.js', () => ({ DownloaderService: { download } }))
vi.mock('../../services/spotify-auth.service.js', () => ({
  SpotifyAuthService: { search, onTokenRefresh: vi.fn() }
}))

const { registerAudioHandlers } = await import('./audio.ipc.js')
const { registerSpotifyHandlers } = await import('./spotify.ipc.js')
registerAudioHandlers()
registerSpotifyHandlers(() => null)

const invoke = (channel: string, ...args: unknown[]) => handlers.get(channel)!({}, ...args)

beforeEach(() => vi.clearAllMocks())

describe('channels that receive text from the renderer', () => {
  it.each([
    ['audio:download', download],
    ['spotify:search', search]
  ])('%s refuses anything but text', async (channel, service) => {
    for (const value of [undefined, null, 42, ['https://a.b'], {}, '  ']) {
      await expect(invoke(channel, value)).rejects.toThrow(TypeError)
    }
    expect(service).not.toHaveBeenCalled()

    await invoke(channel, 'https://example.com/som')
    expect(service).toHaveBeenCalledWith('https://example.com/som')
  })

  it('refuses the Spotify login when there is no window', async () => {
    await expect(invoke('spotify:login')).rejects.toThrow('main window is closed')
  })
})
