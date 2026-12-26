import {
  AudioPlayerStatus, AudioResource, createAudioPlayer, joinVoiceChannel, NoSubscriberBehavior, VoiceConnectionStatus
} from '@discordjs/voice'
import type { DiscordGatewayAdapterLibraryMethods, VoiceConnection } from '@discordjs/voice'
import type { GatewaySendPayload, GatewayVoiceServerUpdateDispatchData, GatewayVoiceState } from 'discord-api-types/v10'
import type { DiscordErrorCode } from '../../../src/shared/types/discord.types.js'
import { OpusQueue } from './opus-queue.js'

export interface VoiceLinkOptions {
  guildId: string
  channelId: string
  /** To the Gateway. False when it is down. */
  send: (payload: GatewaySendPayload) => boolean
  /** The sound arrives in the channel, or stopped arriving while the link tries to come back. */
  onUp: () => void
  onDown: () => void
  /** It gave up, and is already closed. */
  onFailed: (error: DiscordErrorCode) => void
}

export interface VoiceLink {
  addFrame: (frame: Buffer) => void
  onVoiceState: (state: GatewayVoiceState) => void
  onVoiceServer: (server: GatewayVoiceServerUpdateDispatchData) => void
  pingMs: () => number | null
  leave: () => void
}

const JOIN_MS = 20_000
const COME_BACK_MS = 60_000
const RETRY_MS = 5000
/** A server that lets the bot in and drops it at once would go on for ever. */
const MOST_REJOINS = 10
/** Discord asks for the end-to-end encryption, and did not get it. */
const DAVE_REQUIRED = 4017

/** The way of the sound to one voice channel: the packets go out by UDP, with AES-256-GCM and DAVE. */
export function openVoiceLink({ guildId, channelId, send, onUp, onDown, onFailed }: VoiceLinkOptions): VoiceLink {
  const queue = new OpusQueue()
  const player = createAudioPlayer({ behaviors: { noSubscriber: NoSubscriberBehavior.Play } })
  let library: DiscordGatewayAdapterLibraryMethods | null = null
  let isOver = false
  let isUp = false
  let wasUp = false
  let downSince = Date.now()

  const connection: VoiceConnection = joinVoiceChannel({
    guildId, channelId, selfDeaf: true, selfMute: false,
    adapterCreator: (methods) => {
      library = methods
      return { sendPayload: send, destroy: () => void (library = null) }
    }
  })

  const close = () => {
    if (isOver) return
    isOver = true
    clearInterval(timer)
    player.stop(true)
    queue.destroy()
    if (connection.state.status !== VoiceConnectionStatus.Destroyed) connection.destroy()
  }
  const fail = (error: DiscordErrorCode) => {
    if (isOver) return
    close()
    onFailed(error)
  }

  const timer = setInterval(() => {
    if (isUp) return
    const waited = Date.now() - downSince
    if (waited >= (wasUp ? COME_BACK_MS : JOIN_MS)) return fail(wasUp ? 'network' : 'join_failed')
    if (connection.state.status !== VoiceConnectionStatus.Connecting) connection.rejoin()
  }, RETRY_MS)

  connection.on('stateChange', (before, now) => {
    if (isOver) return
    if (now.status === VoiceConnectionStatus.Connecting && (!('networking' in before) || before.networking !== now.networking)) {
      now.networking.once('close', (code: number) => code === DAVE_REQUIRED && fail('encryption'))
    }
    if (now.status === VoiceConnectionStatus.Ready) {
      if (isUp) return
      isUp = wasUp = true
      onUp()
    } else if (isUp) {
      isUp = false
      downSince = Date.now()
      onDown()
    } else if (connection.rejoinAttempts > MOST_REJOINS) fail(wasUp ? 'network' : 'join_failed')
  })
  // Each one also changes the state, which is what matters. The message could have an address of the voice server
  connection.on('error', () => {})
  player.on('error', () => {})
  // The queue never ends by itself, so this is only for a player that gave up on it
  player.on(AudioPlayerStatus.Idle, () => fail('network'))

  connection.subscribe(player)
  // createAudioResource would look for ffmpeg in the computer, and these frames are ready
  player.play(new AudioResource([], [queue], null, 0))

  return {
    addFrame: (frame) => {
      if (!isOver && isUp) queue.add(frame)
    },
    onVoiceState: (state) => library?.onVoiceStateUpdate(state as Parameters<DiscordGatewayAdapterLibraryMethods['onVoiceStateUpdate']>[0]),
    onVoiceServer: (server) => library?.onVoiceServerUpdate(server),
    pingMs: () => connection.ping.udp ?? connection.ping.ws ?? null,
    leave: close
  }
}
