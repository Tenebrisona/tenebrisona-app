import { ChannelType, GatewayDispatchEvents, OverwriteType, PermissionFlagsBits } from 'discord-api-types/v10'
import type { APIOverwrite, APIRole, GatewayDispatchPayload } from 'discord-api-types/v10'
import type { DiscordGuild } from '../../../src/shared/types/discord.types.js'

const { Administrator, ViewChannel, Connect, Speak } = PermissionFlagsBits
const EVERYTHING = ~0n

interface Channel {
  id: string
  name: string
  type: number
  position: number
  overwrites: APIOverwrite[]
}
interface Guild {
  id: string
  name: string
  ownerId: string
  roles: Map<string, bigint>
  /** Of the bot. */
  myRoles: string[]
  channels: Map<string, Channel>
}

interface RawChannel { id: string; type: number; name?: string | null; position?: number; permission_overwrites?: APIOverwrite[] }

const isVoice = ({ type }: { type: number }) => type === ChannelType.GuildVoice || type === ChannelType.GuildStageVoice
const readChannel = (channel: RawChannel): Channel => ({
  id: channel.id, name: channel.name ?? '', type: channel.type, position: channel.position ?? 0, overwrites: channel.permission_overwrites ?? []
})
const readRole = ({ id, permissions }: APIRole): [string, bigint] => [id, BigInt(permissions)]

/** In the order that Discord documents: everyone, the roles together, and the bot itself. */
export function permissionsIn(guild: Pick<Guild, 'id' | 'ownerId' | 'roles' | 'myRoles'>, overwrites: readonly APIOverwrite[], me: string): bigint {
  if (guild.ownerId === me) return EVERYTHING
  // The role of everyone has the id of the server
  const base = [guild.id, ...guild.myRoles].reduce((all, id) => all | (guild.roles.get(id) ?? 0n), 0n)
  if (base & Administrator) return EVERYTHING
  const apply = (permissions: bigint, matching: readonly APIOverwrite[]) => {
    const deny = matching.reduce((all, overwrite) => all | BigInt(overwrite.deny), 0n)
    const allow = matching.reduce((all, overwrite) => all | BigInt(overwrite.allow), 0n)
    return (permissions & ~deny) | allow
  }
  const ofRoles = overwrites.filter(({ type }) => type === OverwriteType.Role)
  return [
    ofRoles.filter(({ id }) => id === guild.id),
    ofRoles.filter(({ id }) => guild.myRoles.includes(id)),
    overwrites.filter(({ type, id }) => type === OverwriteType.Member && id === me)
  ].reduce(apply, base)
}

/** The servers of the bot with their voice channels, kept up to date by what the Gateway tells. */
export class GuildDirectory {
  private readonly guilds = new Map<string, Guild>()
  private readonly me: string

  /** `me` is the id of the bot. */
  constructor(me: string) {
    this.me = me
  }

  /** True when the list may have changed. */
  handle({ t, d }: Pick<GatewayDispatchPayload, 't' | 'd'>): boolean {
    const payload = { t, d } as GatewayDispatchPayload
    switch (payload.t) {
      case GatewayDispatchEvents.GuildCreate: {
        const { id, name, owner_id, roles, members, channels, unavailable } = payload.d
        if (unavailable) return false
        this.guilds.set(id, {
          id, name, ownerId: owner_id,
          roles: new Map(roles.map(readRole)),
          myRoles: members.find(({ user }) => user.id === this.me)?.roles ?? [],
          channels: new Map(channels.filter(isVoice).map((channel) => [channel.id, readChannel(channel as RawChannel)]))
        })
        return true
      }
      case GatewayDispatchEvents.GuildUpdate: {
        const guild = this.guilds.get(payload.d.id)
        if (!guild) return false
        guild.name = payload.d.name
        guild.ownerId = payload.d.owner_id
        guild.roles = new Map(payload.d.roles.map(readRole))
        return true
      }
      case GatewayDispatchEvents.GuildDelete:
        // An outage of Discord is not a goodbye: the server comes back with another GUILD_CREATE
        return !payload.d.unavailable && this.guilds.delete(payload.d.id)
      case GatewayDispatchEvents.ChannelCreate:
      case GatewayDispatchEvents.ChannelUpdate: {
        const channel = payload.d as RawChannel & { guild_id?: string }
        const guild = this.guilds.get(channel.guild_id ?? '')
        if (!guild) return false
        if (!isVoice(channel)) return guild.channels.delete(channel.id)
        guild.channels.set(channel.id, readChannel(channel))
        return true
      }
      case GatewayDispatchEvents.ChannelDelete:
        return this.guilds.get((payload.d as { guild_id?: string }).guild_id ?? '')?.channels.delete(payload.d.id) ?? false
      case GatewayDispatchEvents.GuildRoleCreate:
      case GatewayDispatchEvents.GuildRoleUpdate:
        this.guilds.get(payload.d.guild_id)?.roles.set(...readRole(payload.d.role))
        return true
      case GatewayDispatchEvents.GuildRoleDelete:
        return this.guilds.get(payload.d.guild_id)?.roles.delete(payload.d.role_id) ?? false
      case GatewayDispatchEvents.GuildMemberUpdate: {
        const guild = this.guilds.get(payload.d.guild_id)
        if (!guild || payload.d.user.id !== this.me) return false
        guild.myRoles = payload.d.roles
        return true
      }
      default:
        return false
    }
  }

  list(): DiscordGuild[] {
    return [...this.guilds.values()]
      .map((guild) => ({
        id: guild.id,
        name: guild.name,
        channels: [...guild.channels.values()]
          .map((channel) => ({ ...channel, permissions: permissionsIn(guild, channel.overwrites, this.me) }))
          .filter(({ permissions }) => permissions & ViewChannel)
          // Discord shows the stages with the voice channels, by position and then by age
          .sort((a, b) => a.position - b.position || (BigInt(a.id) < BigInt(b.id) ? -1 : 1))
          .map(({ id, name, type, permissions }) => ({
            id, name, isStage: type === ChannelType.GuildStageVoice, canStream: (permissions & Connect) !== 0n && (permissions & Speak) !== 0n
          }))
      }))
      .sort((a, b) => a.name.localeCompare(b.name))
  }
}
