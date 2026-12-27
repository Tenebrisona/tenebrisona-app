/** The Sealed Archive: what earned enough candles in the channels where people tell their nights. */
import { Routes } from 'discord-api-types/v10'
import { findByName } from './guild.mjs'
import { messageUrl, send } from './messages.mjs'
import { clip, COLORS, linkButton, plainText, row } from './theme.mjs'

export const CANDLES = 5
const SOURCES = ['session-tales', 'soundcraft-and-scenes']
/** A channel of its own, if the server makes one. Until then, the lounge. */
const SHELVES = ['sealed-archive', 'keepers-lounge']

/** Discord sends it with or without the mark that asks for a colored emoji. */
export const isCandle = (emoji) => !emoji?.id && emoji?.name?.replaceAll('\uFE0F', '') === '🕯'

export function buildSealed(message, { guildId, channelId, channelName, candles }) {
  const url = messageUrl(guildId, channelId, message.id)
  // Without the Message Content intent, Discord does not say what is written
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
  return true
}
