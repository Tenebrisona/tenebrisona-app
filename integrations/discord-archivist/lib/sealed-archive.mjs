/** The Sealed Archive: what earned enough candles in the channels where people tell their nights. */
import { ChannelType, OverwriteType, PermissionFlagsBits, Routes } from 'discord-api-types/v10'
import { findByName } from './guild.mjs'
import { messageUrl, send } from './messages.mjs'
import { clip, COLORS, linkButton, plainText, row } from './theme.mjs'

export const CANDLES = 5
const SOURCES = ['session-tales', 'soundcraft-and-scenes']
/** A channel of its own, if the server makes one. Until then, the lounge. */
const SHELF = 'sealed-archive'
const SHELVES = [SHELF, 'keepers-lounge']
const CATEGORY = '🏛️ THE VOID ARCHIVES'

const { ViewChannel, SendMessages, EmbedLinks, SendMessagesInThreads, CreatePublicThreads, CreatePrivateThreads } = PermissionFlagsBits
const WRITING = SendMessages | SendMessagesInThreads | CreatePublicThreads | CreatePrivateThreads

/** The rules of the category, with nobody but the bot, and who the category already lets write, adding to it. */
export function shelfOverwrites(inherited, { guildId, botId }) {
  const rules = new Map(inherited.map(({ id, type, allow, deny }) => [id, { id, type, allow: BigInt(allow), deny: BigInt(deny) }]))
  const change = (id, type, allow, deny) => {
    const rule = rules.get(id) ?? { id, type, allow: 0n, deny: 0n }
    rules.set(id, { id, type, allow: (rule.allow & ~deny) | allow, deny: (rule.deny & ~allow) | deny })
  }
  // The role of everyone has the id of the server
  change(guildId, OverwriteType.Role, 0n, WRITING)
  change(botId, OverwriteType.Member, ViewChannel | SendMessages | EmbedLinks, 0n)
  return [...rules.values()].map((rule) => ({ ...rule, allow: String(rule.allow), deny: String(rule.deny) }))
}

/** Makes #sealed-archive in its category, if the server does not have it. */
export async function ensureSealedArchive(guildId, { rest, directory, botId, log }) {
  const channels = await rest.get(Routes.guildChannels(guildId))
  if (findByName(channels.filter(({ type }) => type !== ChannelType.GuildCategory), SHELF)) return log(`#${SHELF} is already there.`)
  const category = findByName(channels.filter(({ type }) => type === ChannelType.GuildCategory), CATEGORY)
  if (!category) throw new Error(`the server has no category "${CATEGORY}", so the channel was not made`)
  try {
    await rest.post(Routes.guildChannels(guildId), {
      body: {
        name: SHELF, type: ChannelType.GuildText, parent_id: category.id,
        topic: `Tales that earned ${CANDLES} 🕯️ from the table, kept by the Archivist. · Relatos que ganharam ${CANDLES} 🕯️ da mesa, guardados pelo Arquivista.`,
        permission_overwrites: shelfOverwrites(category.permission_overwrites ?? [], { guildId, botId })
      }
    })
  } catch (error) {
    throw new Error(`${error.message}. The bot needs Manage Channels, Manage Roles and every permission that the category sets`, { cause: error })
  }
  directory.forget(guildId)
  log(`#${SHELF} is ready.`)
}

/** Discord sends it with or without the mark that asks for a colored emoji. */
export const isCandle = (emoji) => !emoji?.id && emoji?.name?.replaceAll('\uFE0F', '') === '🕯'

export function buildSealed(message, { guildId, channelId, channelName, candles }) {
  const url = messageUrl(guildId, channelId, message.id)
  // Without Message Content Intent in the Developer Portal, Discord does not say what is written
  const excerpt = plainText(message.content)
  return {
    embeds: [{
      title: '📜 Sealed Archive · Arquivo Selado',
      url,
      description: `${excerpt ? `${clip(excerpt, 600)}\n\n` : ''}<@${message.author.id}> · **#${channelName}**\n${candles} candles were lit for this one. · ${candles} velas foram acesas para este relato.`,
      color: COLORS.LAMP
    }],
    components: [row(linkButton('Read it · Ler', url))]
  }
}

/** Seals the message when it has enough candles, and only once in its life. */
export async function weighCandle(reaction, { rest, directory, state, once }) {
  const { guild_id: guildId, channel_id: channelId, message_id: messageId, emoji } = reaction
  if (!guildId || !isCandle(emoji) || state.has('sealed', messageId)) return false
  const { channels } = await directory.read(guildId)
  let channel = channels.find(({ id }) => id === channelId)
  if (!channel) {
    // A thread is not in the list of channels: what counts is where it is
    const thread = await rest.get(Routes.channel(channelId))
    channel = channels.find(({ id }) => id === thread.parent_id)
  }
  const source = SOURCES.find((name) => channel && findByName([channel], name))
  if (!source) return false

  const message = await rest.get(Routes.channelMessage(channelId, messageId))
  const candles = message.reactions?.find((item) => isCandle(item.emoji))?.count ?? 0
  if (candles < CANDLES || message.author.bot) return false
  const shelf = SHELVES.map((name) => findByName(channels, name)).find(Boolean)
  if (!shelf || !once(`seal:${messageId}`)) return false
  try {
    await send(rest, shelf.id, buildSealed(message, { guildId, channelId, channelName: source, candles }))
  } catch (error) {
    once.forget(`seal:${messageId}`)
    throw error
  }
  await state.add('sealed', messageId)
  await state.write('week', `sealed:${messageId}`, { kind: 'sealed', url: messageUrl(guildId, channelId, messageId) })
  return true
}
