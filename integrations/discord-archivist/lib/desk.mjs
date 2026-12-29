/** The desk of the team: reports of the members, issues made from a message, and the alarm of too many arrivals. */
import { ApplicationCommandType, ButtonStyle, Routes } from 'discord-api-types/v10'
import { refuseOutsiders } from './announcements.mjs'
import { findByName, isPublic, STEWARD_PERMISSIONS } from './guild.mjs'
import { mention, messageUrl, send } from './messages.mjs'
import { APP_URL, button, clip, COLORS, linkButton, LIMITS, row, say } from './theme.mjs'

export const REPORT = 'Report to the team'
export const TO_ISSUE = 'Make an issue on GitHub'
const LOGS = 'server-logs'

/** The report has no text of the message, only the way to it. */
async function report({ interaction, rest, directory, state, respond, locale, once }) {
  await respond.defer()
  const { guild_id: guildId, data, member } = interaction
  const message = data.resolved.messages[data.target_id]
  const { roles, channels } = await directory.read(guildId)
  const logs = findByName(channels, LOGS)
  if (!logs || isPublic(logs, roles, guildId)) {
    return respond.edit({ content: say(locale, { en: 'The server has no private place for this yet. Write to a Maintainer directly.', pt: 'O servidor ainda não tem um lugar reservado para isto. Escreva direto para um Maintainer.' }) })
  }
  const thanks = { content: say(locale, { en: 'The team has it now. Only the team knows that it was you.', pt: 'A equipe já recebeu. Só ela sabe que foi você.' }) }
  const key = `${message.id}:${member.user.id}`
  if (state.has('reports', key) || !once(`report:${key}`)) return respond.edit(thanks)
  const url = messageUrl(guildId, interaction.channel_id, message.id)
  try {
    await send(rest, logs.id, {
      ...mention(findByName(roles, 'Maintainer')),
      embeds: [{
        title: 'A report · Uma denúncia', url,
        description: `**Message · Mensagem:** <@${message.author.id}>, <#${interaction.channel_id}>\n**From · De:** <@${member.user.id}>`,
        color: COLORS.LIVE_CRIMSON, timestamp: new Date().toISOString()
      }],
      components: [row(linkButton('See it · Ver', url), button('Handled · Resolvida', 'desk_report:done', ButtonStyle.Success))]
    })
  } catch (error) {
    once.forget(`report:${key}`)
    throw error
  }
  await state.add('reports', key)
  await respond.edit(thanks)
}

async function closeReport(ctx) {
  if (await refuseOutsiders(ctx)) return
  const { interaction, respond } = ctx
  const [embed] = interaction.message.embeds
  await respond.update({
    embeds: [{ ...embed, description: `${embed.description}\n**Handled by · Resolvida por:** <@${interaction.member.user.id}>`, color: COLORS.SUCCESS_PATINA }],
    components: [row(linkButton('See it · Ver', embed.url))]
  })
}

/** Discord takes 2000 characters in an answer, and the text grows when it goes into an address. */
const MAX_ADDRESS = 1700
export function issueUrl(title, text, source) {
  const build = (body) => `${APP_URL}/issues/new?${new URLSearchParams({ template: 'bug.yml', title, what: `${body}\n\n${source}`.trim() })}`
  // By characters, so that an emoji is never cut in half
  let body = [...text]
  while (build(body.join('')).length > MAX_ADDRESS && body.length) body = body.slice(0, Math.floor(body.length * 0.9))
  return build(body.join(''))
}

/** Nothing leaves Discord here: who opens the link still reads the form, and sends it. */
async function makeIssue(ctx) {
  if (await refuseOutsiders(ctx)) return
  const { interaction, respond, locale } = ctx
  const { data, guild_id: guildId, channel_id: channelId, channel } = interaction
  const message = data.resolved.messages[data.target_id]
  const title = clip(channel?.parent_id && channel.name ? channel.name : message.content || 'Bug', LIMITS.threadName)
  const url = issueUrl(title, message.content ?? '', messageUrl(guildId, channelId, message.id))
  await respond.whisper(say(locale, {
    en: `[Open the issue, already filled in](<${url}>). It is public: take out what is personal. Then use \`/track\` in the post.`,
    pt: `[Abrir a issue, já preenchida](<${url}>). Ela é pública: tire o que for pessoal. Depois, use \`/track\` na postagem.`
  }))
}

const CROWD = 8
const CROWD_TIME = 5 * 60_000
const ALARM_REST = 3_600_000

/** Many arrivals at once can be a good day or an attack: the team decides. */
export function createDoorbell() {
  let arrivals = []
  let lastAlarm = -Infinity
  return async function ring({ guild_id: guildId }, { rest, directory, now }) {
    arrivals = [...arrivals.filter((time) => now() - time < CROWD_TIME), now()]
    if (arrivals.length < CROWD || now() - lastAlarm < ALARM_REST) return
    lastAlarm = now()
    const logs = await directory.channel(guildId, LOGS)
    if (!logs) return
    await send(rest, logs.id, {
      ...mention(await directory.role(guildId, 'Maintainer')),
      embeds: [{
        title: 'Many people at the door · Muita gente na porta',
        description: `${arrivals.length} arrivals in 5 minutes. If it looks like an attack, pause the invites.\n${arrivals.length} chegadas em 5 minutos. Se parecer um ataque, pause os convites.`,
        color: COLORS.LIVE_CRIMSON
      }],
      components: [row(button('Pause invites for 1 hour · Pausar convites por 1 hora', 'desk_door:pause', ButtonStyle.Danger))]
    })
  }
}

async function moveDoor(ctx) {
  if (await refuseOutsiders(ctx)) return
  const { interaction, args: [action], rest, respond, now } = ctx
  const isPausing = action === 'pause'
  const until = isPausing ? new Date(now() + 3_600_000).toISOString() : null
  await respond.deferUpdate()
  await rest.put(`/guilds/${interaction.guild_id}/incident-actions`, { body: { invites_disabled_until: until } })
  await respond.edit({
    components: [row(isPausing
      ? button('Open the invites again · Reabrir os convites', 'desk_door:open')
      : button('Pause invites for 1 hour · Pausar convites por 1 hora', 'desk_door:pause', ButtonStyle.Danger))]
  })
}

export const desk = {
  commands: [
    { type: ApplicationCommandType.Message, name: REPORT, name_localizations: { 'pt-BR': 'Denunciar à equipe' } },
    { type: ApplicationCommandType.Message, name: TO_ISSUE, name_localizations: { 'pt-BR': 'Criar issue no GitHub' }, default_member_permissions: STEWARD_PERMISSIONS }
  ],
  onCommand: { [REPORT]: report, [TO_ISSUE]: makeIssue },
  onComponent: { desk_report: closeReport, desk_door: moveDoor }
}
