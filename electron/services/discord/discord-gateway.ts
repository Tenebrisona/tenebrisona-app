import { DiscordAPIError, HTTPError, REST } from '@discordjs/rest'
import { WebSocketManager, WebSocketShardEvents } from '@discordjs/ws'
import { GatewayCloseCodes, GatewayIntentBits, Routes } from 'discord-api-types/v10'
import type { GatewayDispatchPayload, GatewayReadyDispatchData, GatewaySendPayload } from 'discord-api-types/v10'
import type { SessionInfo } from '@discordjs/ws'
import type { DiscordErrorCode } from '../../../src/shared/types/discord.types.js'

export interface GatewayEvents {
  /** Also after a new session, when a connection that fell could not be resumed. */
  onReady: (data: GatewayReadyDispatchData) => void
  onDispatch: (payload: GatewayDispatchPayload) => void
  onLatency: (ms: number) => void
  /** It fell, and tries again by itself, or it is back. */
  onConnection: (isUp: boolean) => void
  /** It does not come back from this. */
  onFatal: (error: DiscordErrorCode) => void
}

export interface DiscordGateway {
  /** False when the connection is down. */
  send: (payload: GatewaySendPayload) => boolean
  /** In a stage, everybody comes in as audience. */
  askToSpeak: (guildId: string, channelId: string) => Promise<void>
  /** Resolves once Discord knows that the bot left. */
  close: () => Promise<void>
}

export class GatewayError extends Error {
  readonly code: DiscordErrorCode
  constructor(code: DiscordErrorCode) {
    super(`Discord: ${code}`)
    this.code = code
  }
}

const FATAL: ReadonlyMap<number, DiscordErrorCode> = new Map([
  [GatewayCloseCodes.AuthenticationFailed, 'invalid_token'], [GatewayCloseCodes.InvalidShard, 'network'], [GatewayCloseCodes.ShardingRequired, 'network'],
  [GatewayCloseCodes.InvalidAPIVersion, 'network'], [GatewayCloseCodes.InvalidIntents, 'network'], [GatewayCloseCodes.DisallowedIntents, 'network']
])
const TIMEOUT_MS = 10_000

/** A pretend Discord, for the tests. Only in this computer, or the token could be sent to somebody. */
export function testApi(address = process.env.TENEBRISONA_DISCORD_API): string | undefined {
  return address && /^http:\/\/127\.0\.0\.1:\d+\/api$/.test(address) ? address : undefined
}

const codeOf = (error: unknown): DiscordErrorCode =>
  (error instanceof DiscordAPIError || error instanceof HTTPError) && error.status === 401 ? 'invalid_token' : 'network'

/** Rejects with a GatewayError when the bot cannot get in. After that, it comes back by itself from what is not fatal. */
export async function openGateway(token: string, { onReady, onDispatch, onLatency, onConnection, onFatal }: GatewayEvents): Promise<DiscordGateway> {
  const api = testApi()
  const rest = new REST({ version: '10', timeout: TIMEOUT_MS, retries: 1, ...(api && { api }) }).setToken(token)
  let isUp = false
  let isClosed = false
  let session: SessionInfo | null = null
  const manager = new WebSocketManager({
    token, rest,
    // None of them needs a permission in the Developer Portal
    intents: GatewayIntentBits.Guilds | GatewayIntentBits.GuildVoiceStates,
    shardCount: 1, handshakeTimeout: TIMEOUT_MS, helloTimeout: TIMEOUT_MS, readyTimeout: TIMEOUT_MS,
    // Asked before each connection. `destroy` does not reach a shard that waits to try again, and it would bring
    // back a bot that the Keeper turned off: this answer never comes, and the shard stops here
    retrieveSessionInfo: () => (isClosed ? new Promise<never>(() => {}) : session),
    updateSessionInfo: (_shard, info) => {
      session = info
    }
  })
  const close = async () => {
    isClosed = true
    isUp = false
    try {
      await manager.destroy({ reason: 'Tenebrisona closed' })
    } catch {
      // It was not connected
    }
  }

  // Without a listener, an error of the socket would end the app. The connection tries again by itself
  manager.on(WebSocketShardEvents.SocketError, () => {})
  manager.on(WebSocketShardEvents.Error, () => {})
  manager.on(WebSocketShardEvents.Ready, (data) => {
    isUp = true
    if (!isClosed) onReady(data)
  })
  manager.on(WebSocketShardEvents.Resumed, () => {
    isUp = true
    if (!isClosed) onConnection(true)
  })
  manager.on(WebSocketShardEvents.Dispatch, (payload) => {
    if (!isClosed) onDispatch(payload)
  })
  manager.on(WebSocketShardEvents.HeartbeatComplete, ({ latency }) => {
    if (!isClosed) onLatency(latency)
  })
  let refuse: (error: GatewayError) => void = () => {}
  const refused = new Promise<never>((_resolve, reject) => {
    refuse = reject
  })
  refused.catch(() => {})
  manager.on(WebSocketShardEvents.Closed, (closeCode) => {
    isUp = false
    const error = FATAL.get(closeCode)
    if (isClosed) return
    if (!error) return onConnection(false)
    isClosed = true
    refuse(new GatewayError(error))
    onFatal(error)
  })

  let timer: NodeJS.Timeout | undefined
  try {
    const late = new Promise<never>((_resolve, reject) => {
      timer = setTimeout(() => reject(new GatewayError('network')), TIMEOUT_MS * 2)
    })
    const ready = new Promise<void>((resolve) => void manager.once(WebSocketShardEvents.Ready, () => resolve()))
    await Promise.race([Promise.all([manager.connect(), ready]), refused, late])
  } catch (error) {
    await close()
    throw error instanceof GatewayError ? error : new GatewayError(codeOf(error))
  } finally {
    clearTimeout(timer)
  }

  return {
    send: (payload) => {
      if (!isUp) return false
      void Promise.resolve(manager.send(0, payload)).catch(() => {})
      return true
    },
    askToSpeak: async (guildId, channelId) => {
      const route = Routes.guildVoiceState(guildId, '@me')
      try {
        await rest.patch(route, { body: { channel_id: channelId, suppress: false } })
      } catch {
        // Only who moderates the stage may. Anybody else raises the hand
        await rest.patch(route, { body: { channel_id: channelId, request_to_speak_timestamp: new Date().toISOString() } }).catch(() => {})
      }
    },
    close
  }
}
