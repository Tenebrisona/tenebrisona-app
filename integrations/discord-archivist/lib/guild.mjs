/** Finds channels and roles of the server by name, and says who may speak for the project. */
import { ChannelType, PermissionFlagsBits, Routes } from 'discord-api-types/v10'

/** The names carry emojis, accents and curly quotes that people retype: only letters and digits count. */
const plainName = (name) => String(name ?? '').normalize('NFKD').toLowerCase().replace(/[^a-z0-9]/g, '')

export const findByName = (items, name) => {
  const wanted = plainName(name)
  return items.find((item) => item.name === name) ?? items.find((item) => plainName(item.name) === wanted)
}

const CACHE_MS = 10 * 60_000

/** Channels and roles of each server, kept until Discord says that they changed. */
export function createDirectory(rest, now = Date.now) {
  const cache = new Map()

  async function read(guildId) {
    const known = cache.get(guildId)
    if (known && now() - known.at < CACHE_MS) return known
    const [roles, channels] = await Promise.all([rest.get(Routes.guildRoles(guildId)), rest.get(Routes.guildChannels(guildId))])
    const fresh = { roles, channels: channels.filter(({ type }) => type !== ChannelType.GuildCategory), at: now() }
    cache.set(guildId, fresh)
    return fresh
  }

  return {
    read,
    forget: (guildId) => void cache.delete(guildId),
    channel: async (guildId, name) => findByName((await read(guildId)).channels, name),
    role: async (guildId, name) => findByName((await read(guildId)).roles, name)
  }
}

export const STEWARD_ROLES = Object.freeze(['Archivist', 'Maintainer'])

/**
 * Who sees the commands of the team in the menu. It is only the first door: `isSteward` checks the role,
 * because the server can change this one by command.
 */
export const STEWARD_PERMISSIONS = String(PermissionFlagsBits.ManageMessages)

export const hasPermission = (interaction, flag) => {
  const permissions = BigInt(interaction.member?.permissions ?? 0)
  return (permissions & (flag | PermissionFlagsBits.Administrator)) !== 0n
}

export async function isSteward(interaction, directory) {
  if (!interaction.guild_id || !interaction.member) return false
  if (hasPermission(interaction, PermissionFlagsBits.Administrator)) return true
  const { roles } = await directory.read(interaction.guild_id)
  const allowed = STEWARD_ROLES.map((name) => findByName(roles, name)?.id).filter(Boolean)
  return interaction.member.roles.some((id) => allowed.includes(id))
}

const ALL = Object.values(PermissionFlagsBits).reduce((sum, bit) => sum | bit, 0n)

/** What a member may do in the whole server. */
export function serverPermissions(roles, memberRoles, guildId) {
  const own = roles.filter(({ id }) => id === guildId || memberRoles.includes(id))
  const bits = own.reduce((sum, { permissions }) => sum | BigInt(permissions ?? 0), 0n)
  return bits & PermissionFlagsBits.Administrator ? ALL : bits
}

/** The same order as Discord: everyone, then all the roles together, then the member. */
export function channelPermissions(base, channel, { memberRoles, guildId, memberId }) {
  if (base === ALL) return ALL
  const rules = channel.permission_overwrites ?? []
  const apply = (bits, list) => {
    const join = (key) => list.reduce((sum, rule) => sum | BigInt(rule[key]), 0n)
    return (bits & ~join('deny')) | join('allow')
  }
  let bits = apply(base, rules.filter(({ id }) => id === guildId))
  bits = apply(bits, rules.filter(({ id }) => memberRoles.includes(id)))
  bits = apply(bits, rules.filter(({ id }) => id === memberId))
  return bits & PermissionFlagsBits.ViewChannel ? bits : 0n
}

/** Somebody without any role can read it. */
export const isPublic = (channel, roles, guildId) =>
  channelPermissions(serverPermissions(roles, [], guildId), channel, { memberRoles: [], guildId }) !== 0n
