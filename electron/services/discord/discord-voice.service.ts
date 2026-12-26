import { GatewayDispatchEvents } from 'discord-api-types/v10'
import type { GatewayDispatchPayload } from 'discord-api-types/v10'
import type { DiscordChannel, DiscordErrorCode, DiscordStatus } from '../../../src/shared/types/discord.types.js'
import { GatewayError } from './discord-gateway.js'
import type { DiscordGateway, openGateway } from './discord-gateway.js'
import { GuildDirectory } from './guild-directory.js'
import type { VoiceLink, openVoiceLink } from './voice-link.js'

export interface DiscordVoiceOptions {
  openGateway: typeof openGateway
  openVoiceLink: typeof openVoiceLink
  readToken: () => string | null
  /** Throws for what cannot be a token. Null removes it. */
  writeToken: (token: string | null) => void
  onStatus: (status: DiscordStatus) => void
  /** The bot is heard in this channel. */
  onJoined: (guildId: string, channelId: string) => void
  /** As a data URL, or null. */
  loadAvatar: (userId: string, hash: string) => Promise<string | null>
}

export interface DiscordVoice {
  status: () => DiscordStatus
  /** Reads nothing from the disk, so it also works after the database closed. */
  isOff: () => boolean
  /** Rejects when it was not saved. Another token disconnects the bot. */
  setToken: (token: string | null) => Promise<void>
  /** None of these reject because of Discord: what went wrong is in the status. */
  connect: () => Promise<void>
  disconnect: () => Promise<void>
  /** Connects first, if it has to. */
  join: (guildId: string, channelId: string) => Promise<void>
  leave: () => void
  addFrame: (frame: Buffer) => void
  /** For the link that invites the bot. Null while it is offline. */
  applicationId: () => string | null
}

/** Only while a server that is about to be told is waited for. */
const GUILD_WAIT_MS = 8000
const PING_MS = 5000

type Session = Omit<DiscordStatus, 'hasToken' | 'guilds'>
const OFF: Session = { state: 'off', error: null, bot: null, current: null, isMuted: false, isInterrupted: false, pingMs: null }

/** The bot of the Keeper, from the login to the voice channel. It knows nothing of Electron. */
export function createDiscordVoice(options: DiscordVoiceOptions): DiscordVoice {
  let session = OFF
  /** Read once: every change of the status tells it, also while the database closes. */
  let hasToken: boolean | null = null
  let gateway: DiscordGateway | null = null
  let directory: GuildDirectory | null = null
  let link: VoiceLink | null = null
  let me = ''
  let applicationId: string | null = null
  let connecting: Promise<void> | null = null
  /** Each login and each channel has its own number: what arrives late from an old one is ignored. */
  let login = 0
  let visit = 0
  let pinging: NodeJS.Timeout | undefined
  let guildWaiters: (() => void)[] = []

  const status = (): DiscordStatus => ({ ...session, hasToken: (hasToken ??= options.readToken() !== null), guilds: directory?.list() ?? [] })
  const change = (next: Partial<Session>) => {
    session = { ...session, ...next }
    options.onStatus(status())
  }
  const findChannel = (guildId: string, channelId: string): DiscordChannel | undefined =>
    directory?.list().find(({ id }) => id === guildId)?.channels.find(({ id }) => id === channelId)

  const closeLink = () => {
    visit++
    clearInterval(pinging)
    link?.leave()
    link = null
  }
  /** `streaming` and `reconnecting` are the states in which the table counted on the sound. */
  const isTransmitting = () => session.state === 'streaming' || session.state === 'reconnecting'

  const endVisit = (error: DiscordErrorCode | null) => {
    const isInterrupted = error !== null && (isTransmitting() || session.isInterrupted)
    closeLink()
    change({ state: 'ready', error, current: null, isMuted: false, isInterrupted, pingMs: null })
  }

  const onVoiceState = (state: Extract<GatewayDispatchPayload, { t: 'VOICE_STATE_UPDATE' }>['d']) => {
    if (state.user_id !== me || !link || !session.current || state.guild_id !== session.current.guildId) return
    if (state.channel_id === null) {
      // Before it is in, this is only the goodbye to the channel where it was
      if (isTransmitting()) endVisit(findChannel(session.current.guildId, session.current.channelId) ? 'removed' : 'channel_gone')
      return
    }
    link.onVoiceState(state)
    const channelName = findChannel(session.current.guildId, state.channel_id)?.name ?? session.current.channelName
    change({ current: { ...session.current, channelId: state.channel_id, channelName }, isMuted: state.mute || state.suppress })
  }

  const onDispatch = (payload: GatewayDispatchPayload) => {
    if (payload.t === GatewayDispatchEvents.VoiceStateUpdate) return onVoiceState(payload.d)
    if (payload.t === GatewayDispatchEvents.VoiceServerUpdate) {
      if (payload.d.guild_id === session.current?.guildId) link?.onVoiceServer(payload.d)
      return
    }
    if (!directory?.handle(payload)) return
    guildWaiters.forEach((wake) => wake())
    const { current } = session
    if (link && current && !directory.list().some(({ id }) => id === current.guildId)) endVisit('channel_gone')
    else change({})
  }

  const openSession = async () => {
    const mine = ++login
    const token = options.readToken()
    hasToken = token !== null
    if (token === null) return change({ ...OFF, state: 'error', error: 'no_token' })
    change({ ...OFF, state: 'connecting' })
    const isMine = (): boolean => mine === login
    try {
      const opened = await options.openGateway(token, {
        onReady: ({ user, application }) => {
          if (!isMine()) return
          me = user.id
          applicationId = application.id
          // A new session tells every server again. Until then, the ones that it knew are still right
          directory ??= new GuildDirectory(me)
          change({ bot: { name: user.username, avatar: session.bot?.avatar ?? null }, ...(session.state === 'connecting' && gateway && { state: 'ready' as const }) })
          if (user.avatar) {
            void options.loadAvatar(user.id, user.avatar).catch(() => null).then((avatar) => {
              if (isMine() && avatar && session.bot) change({ bot: { ...session.bot, avatar } })
            })
          }
        },
        onDispatch: (payload) => isMine() && onDispatch(payload),
        onLatency: (ms) => isMine() && !link && change({ pingMs: ms }),
        onConnection: (isUp) => {
          // The voice has a connection of its own, and goes on without this one
          if (!isMine() || !gateway || link) return
          change({ state: isUp ? 'ready' : 'connecting', pingMs: null })
        },
        onFatal: (error) => {
          if (!isMine() || !gateway) return
          const isInterrupted = isTransmitting()
          forget()
          change({ ...OFF, state: 'error', error, isInterrupted })
        }
      })
      if (!isMine()) return void opened.close()
      gateway = opened
      change({ state: 'ready' })
    } catch (error) {
      if (!isMine()) return
      forget()
      change({ ...OFF, state: 'error', error: error instanceof GatewayError ? error.code : 'network' })
    }
  }

  /** Lets go of everything of this login. Returns the connection, for who has to close it. */
  const forget = (): DiscordGateway | null => {
    closeLink()
    login++
    const old = gateway
    gateway = null
    directory = null
    guildWaiters.forEach((wake) => wake())
    return old
  }

  const connect = async () => {
    if (gateway) return
    connecting ??= openSession()
    const mine = connecting
    await mine
    if (connecting === mine) connecting = null
  }

  const disconnect = async () => {
    const old = forget()
    connecting = null
    change(OFF)
    await old?.close()
  }

  /** Right after the login, Discord tells the servers one by one. */
  const waitForGuild = async (guildId: string) => {
    const isHere = () => !directory || directory.list().some(({ id }) => id === guildId)
    if (isHere()) return
    await new Promise<void>((resolve) => {
      const finish = () => {
        clearTimeout(timer)
        guildWaiters = guildWaiters.filter((waiter) => waiter !== check)
        resolve()
      }
      const check = () => {
        if (isHere()) finish()
      }
      const timer = setTimeout(finish, GUILD_WAIT_MS)
      guildWaiters.push(check)
    })
  }

  const join = async (guildId: string, channelId: string) => {
    closeLink()
    const mine = visit
    await connect()
    if (!gateway) return
    await waitForGuild(guildId)
    if (mine !== visit || !gateway) return
    const channel = findChannel(guildId, channelId)
    if (!channel) return endVisit('channel_gone')
    if (!channel.canStream) return endVisit('no_permission')

    const { send, askToSpeak } = gateway
    change({ state: 'joining', error: null, current: { guildId, channelId, channelName: channel.name }, isMuted: false, isInterrupted: false, pingMs: null })
    const isMine = () => mine === visit
    link = options.openVoiceLink({
      guildId, channelId, send,
      onUp: () => {
        if (!isMine() || !session.current) return
        change({ state: 'streaming', error: null, isInterrupted: false })
        options.onJoined(session.current.guildId, session.current.channelId)
        if (channel.isStage) void askToSpeak(guildId, channelId)
      },
      onDown: () => isMine() && change({ state: 'reconnecting', isInterrupted: true, pingMs: null }),
      onFailed: (error) => isMine() && endVisit(error)
    })
    pinging = setInterval(() => {
      const pingMs = link?.pingMs() ?? null
      if (pingMs !== session.pingMs) change({ pingMs })
    }, PING_MS)
  }

  return {
    status, connect, disconnect, join,
    isOff: () => session.state === 'off',
    setToken: async (token) => {
      options.writeToken(token)
      hasToken = token !== null
      await disconnect()
    },
    applicationId: () => (gateway ? applicationId : null),
    leave: () => {
      if (gateway) endVisit(null)
    },
    addFrame: (frame) => {
      if (session.state === 'streaming') link?.addFrame(frame)
    }
  }
}
