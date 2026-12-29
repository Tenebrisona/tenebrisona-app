/** `/playtest`: an event of the server in the voice channel of the table, and its invitation. */
import { ApplicationCommandOptionType, GuildScheduledEventEntityType, GuildScheduledEventPrivacyLevel, Routes } from 'discord-api-types/v10'
import { channelOption, DESTINATIONS, pingOption, PINGS, refuseOutsiders } from './announcements.mjs'
import { STEWARD_PERMISSIONS } from './guild.mjs'
import { mention, messageUrl, send } from './messages.mjs'
import { COLORS, isPortugueseLocale, linkButton, row, say } from './theme.mjs'

export const TABLE_CHANNEL = '🎲 Arkham Table (Playtest)'
export const ZONES = ['America/Sao_Paulo', 'America/New_York', 'America/Los_Angeles', 'Europe/Lisbon', 'Europe/London', 'Europe/Berlin', 'UTC']

function wallClock(time, timeZone) {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone, hourCycle: 'h23', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit'
  }).formatToParts(time)
  const get = (type) => Number(parts.find((part) => part.type === type).value)
  return Date.UTC(get('year'), get('month') - 1, get('day'), get('hour'), get('minute'))
}

/** `2027-01-15 20:00` or `15/01/2027 20:00` on the clock of a time zone. Null for what is not a time there. */
export function parseWhen(text, timeZone) {
  const iso = /^(\d{4})-(\d{1,2})-(\d{1,2})[ T](\d{1,2}):(\d{2})$/.exec(text.trim())
  const local = /^(\d{1,2})\/(\d{1,2})\/(\d{4})[ ,]+(\d{1,2}):(\d{2})$/.exec(text.trim())
  if (!iso && !local) return null
  const [year, month, day, hour, minute] = (iso ? iso.slice(1) : [local[3], local[2], local[1], local[4], local[5]]).map(Number)
  const wanted = Date.UTC(year, month - 1, day, hour, minute)
  const check = new Date(wanted)
  if (check.getUTCMonth() !== month - 1 || check.getUTCDate() !== day || check.getUTCHours() !== hour || minute > 59) return null
  // The second round is for the days when the clock changes. An hour that the change skips does not exist
  let time = wanted
  for (let i = 0; i < 2; i++) time += wanted - wallClock(time, timeZone)
  return wallClock(time, timeZone) === wanted ? new Date(time) : null
}

export const WHEN_HINT = {
  en: 'Write the time as `2027-01-15 20:00` (or `15/01/2027 20:00`, day first), in the future.',
  pt: 'Escreva a hora como `15/01/2027 20:00` (ou `2027-01-15 20:00`), no futuro.'
}

export function buildInvite({ title, details, start, url }, role) {
  const seconds = Math.floor(start.getTime() / 1000)
  return {
    ...mention(role),
    embeds: [{
      title: `Playtest · ${title}`,
      url,
      description: [
        ...(details ? [details, ''] : []),
        `**When · Quando:** <t:${seconds}:F> (<t:${seconds}:R>)`,
        `**Where · Onde:** ${TABLE_CHANNEL}`,
        '',
        'Mark your interest in the event, and Discord calls you when the table opens.',
        'Marque o seu interesse no evento, e o Discord avisa quando a mesa abrir.'
      ].join('\n'),
      color: COLORS.LAMP
    }],
    components: [row(linkButton('See the event · Ver o evento', url))]
  }
}

async function schedule(ctx) {
  const { interaction, options, rest, directory, respond, locale, now } = ctx
  if (await refuseOutsiders(ctx)) return
  const start = parseWhen(options.when, options.timezone ?? (isPortugueseLocale(locale) ? 'America/Sao_Paulo' : 'UTC'))
  if (!start || start.getTime() <= now()) return respond.whisper(say(locale, WHEN_HINT))

  await respond.defer()
  const { guild_id: guildId } = interaction
  const table = await directory.channel(guildId, TABLE_CHANNEL)
  const channelName = DESTINATIONS[options.channel ?? 'announcements']
  const target = await directory.channel(guildId, channelName)
  if (!table || !target) {
    const missing = table ? `#${channelName}` : TABLE_CHANNEL
    return respond.edit({ content: say(locale, { en: `The server has no ${missing}. Nothing was created.`, pt: `O servidor não tem ${missing}. Nada foi criado.` }) })
  }
  const event = await rest.post(Routes.guildScheduledEvents(guildId), {
    body: {
      channel_id: table.id, name: options.title, description: options.details,
      privacy_level: GuildScheduledEventPrivacyLevel.GuildOnly, entity_type: GuildScheduledEventEntityType.Voice,
      scheduled_start_time: start.toISOString(), scheduled_end_time: new Date(start.getTime() + (options.hours ?? 3) * 3_600_000).toISOString()
    }
  })
  // From here on, the bot reminds, opens and closes it by itself: almanac.mjs
  await ctx.state.write('playtests', event.id, { title: options.title, channel: channelName, ping: options.ping ?? 'none' })
  const url = `https://discord.com/events/${guildId}/${event.id}`
  try {
    const pinged = PINGS[options.ping ?? 'none']
    const role = pinged ? await directory.role(guildId, pinged) : undefined
    const sent = await send(rest, target.id, buildInvite({ title: options.title, details: options.details, start, url }, role))
    await respond.edit({ content: say(locale, { en: `Event created, and the invitation is out: ${messageUrl(guildId, target.id, sent.id)}`, pt: `Evento criado, e o convite saiu: ${messageUrl(guildId, target.id, sent.id)}` }) })
  } catch (error) {
    ctx.warn('The invitation of a playtest failed:', error.message)
    await respond.edit({ content: say(locale, { en: `The event exists, but the invitation did not go out. Share it by hand: ${url}`, pt: `O evento existe, mas o convite não saiu. Compartilhe à mão: ${url}` }) })
  }
}

const { String: STRING, Integer: INTEGER } = ApplicationCommandOptionType
export const playtest = {
  commands: [{
    name: 'playtest', description: 'Schedule a playtest at the Arkham Table and invite the server',
    description_localizations: { 'pt-BR': 'Agenda um playtest na Arkham Table e convida o servidor' },
    default_member_permissions: STEWARD_PERMISSIONS,
    options: [
      { type: STRING, name: 'title', description: 'Name of the session', description_localizations: { 'pt-BR': 'Nome da sessão' }, required: true, max_length: 100 },
      { type: STRING, name: 'when', description: '2027-01-15 20:00', description_localizations: { 'pt-BR': '15/01/2027 20:00' }, required: true, max_length: 20 },
      {
        type: STRING, name: 'timezone', description: 'Clock of that time (UTC if you leave it out)',
        description_localizations: { 'pt-BR': 'Fuso dessa hora (Brasília, se ficar vazio)' }, choices: ZONES.map((zone) => ({ name: zone, value: zone }))
      },
      { type: INTEGER, name: 'hours', description: 'How long it lasts (3 by default)', description_localizations: { 'pt-BR': 'Duração em horas (3, se ficar vazio)' }, min_value: 1, max_value: 12 },
      { type: STRING, name: 'details', description: 'What will be tested, and who can join', description_localizations: { 'pt-BR': 'O que será testado e quem pode participar' }, max_length: 900 },
      channelOption, pingOption
    ]
  }],
  onCommand: { playtest: schedule }
}
