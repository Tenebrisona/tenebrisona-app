import { beforeEach, expect, it, vi } from 'vitest'

type Handler = (event: unknown, ...args: unknown[]) => unknown
const mocks = vi.hoisted(() => ({
  handlers: new Map<string, Handler>(),
  quitting: [] as ((event: { preventDefault: () => void }) => void)[],
  quit: vi.fn(),
  writeText: vi.fn(),
  writeToken: vi.fn(),
  settings: {} as Record<string, unknown>,
  discord: {
    isOff: vi.fn(() => false), status: vi.fn(() => ({ state: 'streaming', hasToken: true })), setToken: vi.fn(async () => {}), connect: vi.fn(async () => {}), disconnect: vi.fn(async () => {}),
    join: vi.fn(async () => {}), leave: vi.fn(), addFrame: vi.fn(), applicationId: vi.fn((): string | null => '222222222222222222')
  }
}))
vi.mock('electron', () => ({
  app: { on: (_name: string, listener: never) => mocks.quitting.push(listener), quit: mocks.quit },
  clipboard: { writeText: mocks.writeText },
  ipcMain: { handle: (channel: string, handler: Handler) => mocks.handlers.set(channel, handler), on: (channel: string, handler: Handler) => mocks.handlers.set(channel, handler) }
}))
vi.mock('../../services/discord/discord-gateway.js', () => ({ openGateway: vi.fn(), testApi: () => undefined }))
vi.mock('../../services/discord/voice-link.js', () => ({ openVoiceLink: vi.fn() }))
vi.mock('../../services/discord/discord-token.js', () => ({ readDiscordToken: () => 'token', writeDiscordToken: mocks.writeToken }))
vi.mock('../../services/discord/discord-voice.service.js', () => ({ createDiscordVoice: () => mocks.discord }))
vi.mock('./settings.ipc.js', () => ({ readSettings: () => mocks.settings, saveSettings: vi.fn() }))
vi.mock('../broadcast.js', () => ({ broadcast: vi.fn() }))

const load = async () => {
  vi.resetModules()
  mocks.handlers.clear()
  mocks.quitting.length = 0
  const module = await import('./discord.ipc.js')
  module.registerDiscordHandlers()
  return module
}
const invoke = async (channel: string, ...args: unknown[]) => mocks.handlers.get(channel)!({}, ...args)
const [GUILD, CHANNEL] = ['333333333333333333', '444444444444444444']

beforeEach(() => {
  vi.clearAllMocks()
  mocks.settings = { discordAutoConnect: false, discordLastGuildId: GUILD, discordLastChannelId: CHANNEL }
})

it('checks what the page sends', async () => {
  await load()
  for (const token of ['', 1, undefined, 'x'.repeat(201)]) await expect(invoke('discord:setToken', token)).rejects.toThrow('token')
  for (const ids of [[1, CHANNEL], [GUILD, '../users'], [GUILD], ['', CHANNEL]]) await expect(invoke('discord:joinChannel', ...ids)).rejects.toThrow('id of Discord')
  expect(mocks.discord.setToken).not.toHaveBeenCalled()
  expect(mocks.discord.join).not.toHaveBeenCalled()
  expect(await invoke('discord:joinChannel', GUILD, CHANNEL)).toEqual({ state: 'streaming', hasToken: true })
  await invoke('discord:setToken', null)
  expect(mocks.discord.setToken).toHaveBeenCalledWith(null)
})

it('lets only packets of Opus through, and no more than the sound needs', async () => {
  vi.useFakeTimers()
  await load()
  for (const frame of [null, 'x', [1, 2], new Uint8Array(0), new Uint8Array(1276), new ArrayBuffer(3)]) await invoke('discord:opusFrame', frame)
  expect(mocks.discord.addFrame).not.toHaveBeenCalled()
  const whole = new Uint8Array([9, 1, 2, 3, 9])
  await invoke('discord:opusFrame', whole.subarray(1, 4))
  expect(mocks.discord.addFrame).toHaveBeenCalledWith(Buffer.from([1, 2, 3]))
  for (let i = 0; i < 500; i++) await invoke('discord:opusFrame', whole)
  expect(mocks.discord.addFrame.mock.calls.length).toBeLessThanOrEqual(100)
  vi.useRealTimers()
})

it('makes the official link, with the two permissions and nothing else', async () => {
  await load()
  const url = 'https://discord.com/oauth2/authorize?client_id=222222222222222222&scope=bot&permissions=3145728'
  expect(await invoke('discord:copyInviteUrl')).toBe(url)
  expect(mocks.writeText).toHaveBeenCalledWith(url)
  mocks.discord.applicationId.mockReturnValueOnce(null)
  expect(await invoke('discord:copyInviteUrl')).toBeNull()
})

it('only goes back to the last channel when the Keeper asked, and once', async () => {
  await (await load()).resumeDiscord()
  expect(mocks.discord.join).not.toHaveBeenCalled()
  mocks.settings.discordAutoConnect = true
  const { resumeDiscord } = await load()
  await resumeDiscord()
  await resumeDiscord()
  expect(mocks.discord.join.mock.calls).toEqual([[GUILD, CHANNEL]])
})

it('holds the end of the app until the bot leaves, for a moment at most', async () => {
  vi.useFakeTimers()
  await load()
  mocks.discord.disconnect.mockReturnValueOnce(new Promise(() => {}))
  const event = { preventDefault: vi.fn() }
  mocks.quitting[0](event)
  expect(event.preventDefault).toHaveBeenCalledTimes(1)
  expect(mocks.discord.disconnect).toHaveBeenCalledTimes(1)
  expect(mocks.quit).not.toHaveBeenCalled()
  await vi.advanceTimersByTimeAsync(1500)
  expect(mocks.quit).toHaveBeenCalledTimes(1)
  mocks.quitting[0](event)
  expect(event.preventDefault).toHaveBeenCalledTimes(1)
  vi.useRealTimers()
})

it('closes at once when the bot is off, without asking anything of a database that may be closed', async () => {
  await load()
  mocks.discord.isOff.mockReturnValueOnce(true)
  const event = { preventDefault: vi.fn() }
  mocks.quitting[0](event)
  expect(event.preventDefault).not.toHaveBeenCalled()
  expect(mocks.discord.status).not.toHaveBeenCalled()
})
