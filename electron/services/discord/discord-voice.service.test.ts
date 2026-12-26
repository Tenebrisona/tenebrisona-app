import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { GatewayDispatchPayload, GatewayReadyDispatchData } from 'discord-api-types/v10'
import type { DiscordStatus } from '../../../src/shared/types/discord.types.js'
import { GatewayError } from './discord-gateway.js'
import type { DiscordGateway, GatewayEvents } from './discord-gateway.js'
import { createDiscordVoice } from './discord-voice.service.js'
import type { DiscordVoice } from './discord-voice.service.js'
import type { VoiceLinkOptions } from './voice-link.js'

const TOKEN = 'the-secret-of-this-test'
const [GUILD, CHANNEL, CLOSED, STAGE] = ['1', '10', '11', '12']
const ALL = String(1n << 10n | 1n << 20n | 1n << 21n)

let discord: DiscordVoice
let token: string | null
let events: GatewayEvents
let gateway: { [K in keyof DiscordGateway]: ReturnType<typeof vi.fn> }
let openGateway: ReturnType<typeof vi.fn>
const links: { options: VoiceLinkOptions; leave: ReturnType<typeof vi.fn>; addFrame: ReturnType<typeof vi.fn>; onVoiceState: ReturnType<typeof vi.fn>; onVoiceServer: ReturnType<typeof vi.fn> }[] = []
const statuses: DiscordStatus[] = []
const onJoined = vi.fn()

const tell = (t: string, d: object) => events.onDispatch({ t, d } as unknown as GatewayDispatchPayload)
const ready = () => events.onReady({ user: { id: 'me', username: 'Azathoth', avatar: 'hash' }, application: { id: 'app' } } as GatewayReadyDispatchData)
const guild = () => tell('GUILD_CREATE', {
  id: GUILD, name: 'Miskatonic', owner_id: '9', roles: [{ id: GUILD, permissions: ALL }], members: [{ user: { id: 'me' }, roles: [] }],
  channels: [
    { id: CHANNEL, type: 2, name: 'Mesa' }, { id: STAGE, type: 13, name: 'Palco' },
    { id: CLOSED, type: 2, name: 'Fechado', permission_overwrites: [{ id: GUILD, type: 0, allow: '0', deny: String(1n << 21n) }] }
  ]
})
const voiceState = (channel_id: string | null, change: object = {}) =>
  tell('VOICE_STATE_UPDATE', { guild_id: GUILD, user_id: 'me', channel_id, mute: false, suppress: false, ...change })
const link = () => links.at(-1)!
/** In the channel, with the sound going out. */
const stream = async (channel = CHANNEL) => {
  await discord.join(GUILD, channel)
  link().options.onUp()
}

beforeEach(() => {
  vi.useFakeTimers()
  links.length = 0
  statuses.length = 0
  onJoined.mockClear()
  token = TOKEN
  gateway = { send: vi.fn(() => true), askToSpeak: vi.fn(async () => {}), close: vi.fn(async () => {}) }
  openGateway = vi.fn(async (_token: string, given: GatewayEvents) => {
    events = given
    ready()
    guild()
    return gateway as unknown as DiscordGateway
  })
  discord = createDiscordVoice({
    openGateway: openGateway as never,
    openVoiceLink: (options) => {
      const link = { options, leave: vi.fn(), addFrame: vi.fn(), onVoiceState: vi.fn(), onVoiceServer: vi.fn(), pingMs: () => 42 }
      links.push(link)
      return link
    },
    readToken: () => token,
    writeToken: (next) => {
      token = next
    },
    onStatus: (status) => statuses.push(status),
    onJoined,
    loadAvatar: async () => 'data:image/png;base64,AA=='
  })
})
afterEach(() => vi.useRealTimers())

describe('the login', () => {
  it('goes from off to ready, with the servers, the name and the picture, and never with the token', async () => {
    expect(discord.status()).toMatchObject({ state: 'off', hasToken: true, bot: null, guilds: [] })
    expect(discord.applicationId()).toBeNull()
    await discord.connect()
    await vi.advanceTimersByTimeAsync(0)
    expect(statuses[0].state).toBe('connecting')
    expect(discord.status()).toMatchObject({ state: 'ready', error: null, bot: { name: 'Azathoth', avatar: 'data:image/png;base64,AA==' } })
    expect(discord.status().guilds[0].channels.map(({ name, canStream }) => [name, canStream])).toEqual([['Mesa', true], ['Fechado', false], ['Palco', true]])
    expect(discord.applicationId()).toBe('app')
    expect(JSON.stringify(statuses)).not.toContain(TOKEN)
  })

  it('asks for the token first', async () => {
    token = null
    await discord.connect()
    expect(discord.status()).toMatchObject({ state: 'error', error: 'no_token', hasToken: false })
    expect(openGateway).not.toHaveBeenCalled()
  })

  it.each([[new GatewayError('invalid_token'), 'invalid_token'], [new Error('anything'), 'network']])('tells %s', async (error, code) => {
    openGateway.mockRejectedValueOnce(error)
    await discord.connect()
    expect(discord.status()).toMatchObject({ state: 'error', error: code, guilds: [] })
    await discord.connect()
    expect(discord.status().state).toBe('ready')
  })

  it('opens one connection, however many times it is asked', async () => {
    await Promise.all([discord.connect(), discord.connect()])
    await discord.connect()
    expect(openGateway).toHaveBeenCalledTimes(1)
  })

  it('closes a login that the Keeper gave up on when it arrives', async () => {
    let arrive = () => {}
    openGateway.mockImplementationOnce(() => new Promise((resolve) => {
      arrive = () => resolve(gateway)
    }))
    const connecting = discord.connect()
    await discord.disconnect()
    arrive()
    await connecting
    expect(gateway.close).toHaveBeenCalledTimes(1)
    expect(discord.status().state).toBe('off')
  })

  it('leaves Discord when the token changes', async () => {
    await stream()
    await discord.setToken(null)
    expect(link().leave).toHaveBeenCalled()
    expect(gateway.close).toHaveBeenCalled()
    expect(discord.status()).toMatchObject({ state: 'off', hasToken: false, guilds: [], bot: null })
  })

  it('follows the connection while it is in no channel', async () => {
    await discord.connect()
    events.onConnection(false)
    expect(discord.status().state).toBe('connecting')
    events.onConnection(true)
    expect(discord.status().state).toBe('ready')
  })
})

describe('the channel', () => {
  it('connects first when it has to, and remembers the channel once it is heard', async () => {
    await discord.join(GUILD, CHANNEL)
    expect(discord.status()).toMatchObject({ state: 'joining', current: { guildId: GUILD, channelId: CHANNEL, channelName: 'Mesa' } })
    expect(onJoined).not.toHaveBeenCalled()
    link().options.onUp()
    expect(discord.status().state).toBe('streaming')
    expect(onJoined).toHaveBeenCalledWith(GUILD, CHANNEL)
    await vi.advanceTimersByTimeAsync(5000)
    expect(discord.status().pingMs).toBe(42)
  })

  it('waits for a server that Discord has not told yet', async () => {
    openGateway.mockImplementationOnce(async (_token: string, given: GatewayEvents) => {
      events = given
      ready()
      return gateway
    })
    const joining = discord.join(GUILD, CHANNEL)
    await vi.advanceTimersByTimeAsync(1000)
    expect(links).toHaveLength(0)
    guild()
    await joining
    expect(links).toHaveLength(1)
  })

  it.each([[CLOSED, 'no_permission'], ['404', 'channel_gone']])('does not try %s', async (channel, error) => {
    await discord.join(GUILD, channel)
    expect(links).toHaveLength(0)
    expect(discord.status()).toMatchObject({ state: 'ready', error, current: null, isInterrupted: false })
  })

  it('leaves the old channel before the new one, and does not hear the goodbye as a removal', async () => {
    await stream()
    await discord.join(GUILD, STAGE)
    expect(links[0].leave).toHaveBeenCalled()
    voiceState(null)
    expect(discord.status()).toMatchObject({ state: 'joining', current: { channelId: STAGE } })
    link().options.onUp()
    expect(gateway.askToSpeak).toHaveBeenCalledWith(GUILD, STAGE)
    // What the old link says now is about nobody
    links[0].options.onFailed('network')
    expect(discord.status().state).toBe('streaming')
  })

  it('passes on to the link only what is about the bot', async () => {
    await stream()
    voiceState(CHANNEL, { user_id: 'somebody' })
    expect(link().onVoiceState).not.toHaveBeenCalled()
    voiceState(CHANNEL)
    tell('VOICE_SERVER_UPDATE', { guild_id: 'another', endpoint: 'x' })
    tell('VOICE_SERVER_UPDATE', { guild_id: GUILD, endpoint: 'x' })
    expect([link().onVoiceState.mock.calls.length, link().onVoiceServer.mock.calls.length]).toEqual([1, 1])
  })

  it('tells when Discord mutes it, and follows whoever drags it to another channel', async () => {
    await stream()
    voiceState(CHANNEL, { suppress: true })
    expect(discord.status().isMuted).toBe(true)
    voiceState(STAGE)
    expect(discord.status()).toMatchObject({ isMuted: false, current: { channelId: STAGE, channelName: 'Palco' } })
  })

  it('leaves at once', async () => {
    await stream()
    discord.leave()
    expect(link().leave).toHaveBeenCalledTimes(1)
    expect(discord.status()).toMatchObject({ state: 'ready', error: null, current: null, isInterrupted: false })
  })
})

describe('a transmission that stops by itself', () => {
  it('is told from the first moment, and forgotten when it is back', async () => {
    await stream()
    link().options.onDown()
    expect(discord.status()).toMatchObject({ state: 'reconnecting', isInterrupted: true })
    link().options.onUp()
    expect(discord.status()).toMatchObject({ state: 'streaming', isInterrupted: false })
  })

  it('goes on without the Gateway, which is another connection', async () => {
    await stream()
    events.onConnection(false)
    expect(discord.status().state).toBe('streaming')
  })

  it.each([
    ['somebody removes the bot', () => voiceState(null), { state: 'ready', error: 'removed' }],
    ['the channel is deleted', () => {
      tell('CHANNEL_DELETE', { id: CHANNEL, guild_id: GUILD })
      voiceState(null)
    }, { state: 'ready', error: 'channel_gone' }],
    ['the bot leaves the server', () => tell('GUILD_DELETE', { id: GUILD }), { state: 'ready', error: 'channel_gone' }],
    ['the network does not come back', () => {
      link().options.onDown()
      link().options.onFailed('network')
    }, { state: 'ready', error: 'network' }],
    ['the token is changed in the portal', () => events.onFatal('invalid_token'), { state: 'error', error: 'invalid_token' }]
  ])('because %s', async (_name, happen, expected) => {
    await stream()
    happen()
    expect(discord.status()).toMatchObject({ ...expected, isInterrupted: true, current: null })
    expect(link().leave).toHaveBeenCalled()
    await discord.disconnect()
    expect(discord.status().isInterrupted).toBe(false)
  })
})

it('sends the frames only while it is heard', async () => {
  const frame = Buffer.from([1])
  discord.addFrame(frame)
  await discord.join(GUILD, CHANNEL)
  discord.addFrame(frame)
  expect(link().addFrame).not.toHaveBeenCalled()
  link().options.onUp()
  discord.addFrame(frame)
  expect(link().addFrame).toHaveBeenCalledTimes(1)
  await discord.disconnect()
  discord.addFrame(frame)
  expect(link().addFrame).toHaveBeenCalledTimes(1)
  expect(vi.getTimerCount()).toBe(0)
})
