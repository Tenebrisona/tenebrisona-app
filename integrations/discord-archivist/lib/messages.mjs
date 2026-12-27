/** Every message and answer of the bot goes through here: nobody is mentioned unless the caller names the role. */
import { randomBytes } from 'node:crypto'
import { ChannelType, InteractionResponseType, MessageFlags, Routes } from 'discord-api-types/v10'
import { EPHEMERAL } from './theme.mjs'

const NOBODY = { parse: [] }
const quiet = (data) => ({ allowed_mentions: NOBODY, ...data })

/** What makes a message call one role, and nobody else. */
export const mention = (role) => (role ? { content: `<@&${role.id}>`, allowed_mentions: { roles: [role.id] } } : {})

export const messageUrl = (guildId, channelId, messageId) => `https://discord.com/channels/${guildId}/${channelId}/${messageId}`

/** The nonce keeps a retry of the network from posting twice. */
export const send = (rest, channelId, data, files) =>
  rest.post(Routes.channelMessages(channelId), { body: { nonce: randomBytes(12).toString('hex'), enforce_nonce: true, ...quiet(data) }, files })

export const canCrosspost = (channel) => channel?.type === ChannelType.GuildAnnouncement
export const isCrossposted = (message) => ((message.flags ?? 0) & MessageFlags.Crossposted) !== 0

/** Sends a message of an announcement channel to the servers that follow it. */
export const crosspost = (rest, channelId, messageId) => rest.post(Routes.channelMessageCrosspost(channelId, messageId))

/** The answers to one interaction. Discord waits 3 seconds for the first: whoever needs longer calls `defer` before. */
export function createResponder(rest, interaction) {
  let isAnswered = false
  const answer = async (type, data, files) => {
    isAnswered = true
    await rest.post(Routes.interactionCallback(interaction.id, interaction.token), { auth: false, body: { type, data }, files })
  }
  const edit = (data) =>
    rest.patch(Routes.webhookMessage(interaction.application_id, interaction.token), { auth: false, body: quiet(data) })

  return {
    reply: (data, files) => answer(InteractionResponseType.ChannelMessageWithSource, quiet(data), files),
    whisper: (content) => answer(InteractionResponseType.ChannelMessageWithSource, quiet({ flags: EPHEMERAL, content })),
    /** Changes the message that has the button. */
    update: (data) => answer(InteractionResponseType.UpdateMessage, quiet(data)),
    modal: (data) => answer(InteractionResponseType.Modal, data),
    defer: () => answer(InteractionResponseType.DeferredChannelMessageWithSource, { flags: EPHEMERAL }),
    deferUpdate: () => answer(InteractionResponseType.DeferredMessageUpdate),
    edit,
    /** Something broke. It never replaces a message: a button may be on one that everybody reads. */
    fail: (content) => {
      if (!isAnswered) return answer(InteractionResponseType.ChannelMessageWithSource, quiet({ flags: EPHEMERAL, content }))
      return rest.post(Routes.webhook(interaction.application_id, interaction.token), { auth: false, body: quiet({ flags: EPHEMERAL, content }) })
    }
  }
}
