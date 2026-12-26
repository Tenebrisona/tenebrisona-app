export const DISCORD_TOKEN_MAX_LENGTH = 200
/** The largest packet that Opus can make. */
export const OPUS_PACKET_MAX_BYTES = 1275

/** Three parts with dots between them. Only Discord knows if it is a real one. */
export const isBotTokenShape = (token: string): boolean =>
  token.length <= DISCORD_TOKEN_MAX_LENGTH && /^[\w-]{18,}\.[\w-]{4,}\.[\w-]{20,}$/.test(token)

/** The ids of Discord do not fit in a number. */
export const isSnowflake = (id: unknown): id is string => typeof id === 'string' && /^\d{17,20}$/.test(id)

export type DiscordErrorCode =
  | 'no_token'
  | 'invalid_token'
  /** No answer, or the connection fell and did not come back. */
  | 'network'
  /** The bot may not connect or speak in the channel. */
  | 'no_permission'
  /** The channel is gone, or the bot left the server. */
  | 'channel_gone'
  /** Discord did not let it in, or did not answer in time. */
  | 'join_failed'
  /** Somebody disconnected the bot from the channel. */
  | 'removed'
  /** The end-to-end encryption that Discord asks for (DAVE) could not be made. */
  | 'encryption'

export interface DiscordChannel {
  id: string
  name: string
  isStage: boolean
  /** The bot may connect and speak in it. */
  canStream: boolean
}

export interface DiscordGuild {
  id: string
  name: string
  /** In the order of Discord, and only the ones that the bot sees. */
  channels: DiscordChannel[]
}

export interface DiscordStatus {
  /**
   * `ready`: the bot is online, in no channel. `reconnecting`: it fell in the middle of a transmission, and is
   * trying to come back. `error`: it is offline because of `error`.
   */
  state: 'off' | 'connecting' | 'ready' | 'joining' | 'streaming' | 'reconnecting' | 'error'
  /** With `ready`, why the last channel did not work. */
  error: DiscordErrorCode | null
  /** The token itself never comes to the page. */
  hasToken: boolean
  /** `avatar` is a data URL. */
  bot: { name: string; avatar: string | null } | null
  guilds: DiscordGuild[]
  /** Where it is, or is going to. */
  current: { guildId: string; channelId: string; channelName: string } | null
  /** Discord muted the bot, or it is in the audience of a stage: nobody hears it. */
  isMuted: boolean
  /** The transmission stopped, and the Keeper did not ask for it. It lasts until it is back or the Keeper does something. */
  isInterrupted: boolean
  /** Round trip to Discord. Null until it is known. */
  pingMs: number | null
}
