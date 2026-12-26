import { EventEmitter } from 'node:events'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'

const voice = vi.hoisted(() => ({ connection: null as never as FakeConnection, player: null as never as FakePlayer }))
vi.mock('@discordjs/voice', () => ({
  AudioPlayerStatus: { Idle: 'idle' },
  AudioResource: class {},
  NoSubscriberBehavior: { Play: 'play' },
  VoiceConnectionStatus: { Connecting: 'connecting', Destroyed: 'destroyed', Disconnected: 'disconnected', Ready: 'ready', Signalling: 'signalling' },
  createAudioPlayer: () => voice.player,
  joinVoiceChannel: () => voice.connection
}))
const { openVoiceLink } = await import('./voice-link.js')

type State = { status: string; networking?: EventEmitter }
class FakeConnection extends EventEmitter {
  state: State = { status: 'signalling' }
  rejoinAttempts = 0
  ping = { udp: undefined, ws: 30 }
  rejoin = vi.fn(() => {
    this.rejoinAttempts++
  })
  subscribe = vi.fn()
  destroy = vi.fn(() => this.go('destroyed'))
  go(status: string, networking?: EventEmitter) {
    const before = this.state
    this.state = { status, ...(networking && { networking }) }
    this.emit('stateChange', before, this.state)
  }
}
class FakePlayer extends EventEmitter {
  play = vi.fn()
  stop = vi.fn()
}

const events = { onUp: vi.fn(), onDown: vi.fn(), onFailed: vi.fn() }
const open = () => openVoiceLink({ guildId: '1', channelId: '2', send: () => true, ...events })

beforeEach(() => {
  vi.useFakeTimers()
  vi.clearAllMocks()
  voice.connection = new FakeConnection()
  voice.player = new FakePlayer()
})
afterEach(() => {
  expect(vi.getTimerCount()).toBe(0)
  vi.useRealTimers()
})

it('gives up on a channel that does not let it in after 20 seconds', () => {
  open()
  vi.advanceTimersByTime(19_000)
  expect(events.onFailed).not.toHaveBeenCalled()
  vi.advanceTimersByTime(1000)
  expect(events.onFailed.mock.calls).toEqual([['join_failed']])
  expect(voice.connection.destroy).toHaveBeenCalledTimes(1)
})

it('tries for a minute to come back, tells once that it fell, and once that it is back', () => {
  const link = open()
  voice.connection.go('ready')
  expect(link.pingMs()).toBe(30)
  voice.connection.go('disconnected')
  voice.connection.go('signalling')
  expect(events.onDown).toHaveBeenCalledTimes(1)
  vi.advanceTimersByTime(55_000)
  expect(voice.connection.rejoin).toHaveBeenCalled()
  voice.connection.rejoinAttempts = 0
  voice.connection.go('ready')
  expect(events.onUp).toHaveBeenCalledTimes(2)
  voice.connection.go('disconnected')
  vi.advanceTimersByTime(60_000)
  expect(events.onFailed.mock.calls).toEqual([['network']])
})

it('stops at a server that lets it in and drops it again and again', () => {
  open()
  voice.connection.rejoinAttempts = 11
  voice.connection.go('disconnected')
  expect(events.onFailed.mock.calls).toEqual([['join_failed']])
})

it('tells when Discord refuses it for the encryption (4017), and no other code ends it', () => {
  open()
  const networking = new EventEmitter()
  voice.connection.go('connecting', networking)
  networking.emit('close', 4006)
  expect(events.onFailed).not.toHaveBeenCalled()
  const next = new EventEmitter()
  voice.connection.go('connecting', next)
  next.emit('close', 4017)
  expect(events.onFailed.mock.calls).toEqual([['encryption']])
})

it('lets go of the player and of the connection when it leaves, and tells nothing more', () => {
  const link = open()
  voice.connection.go('ready')
  link.leave()
  link.leave()
  expect(voice.player.stop).toHaveBeenCalledTimes(1)
  expect(voice.connection.destroy).toHaveBeenCalledTimes(1)
  link.addFrame(Buffer.from([1]))
  voice.player.emit('idle')
  expect([events.onDown.mock.calls, events.onFailed.mock.calls]).toEqual([[], []])
})
