/** `/table`: somebody opens a table, and people take the seats with a button. The bot keeps the queue and the clock. */
import { ApplicationCommandOptionType, ButtonStyle, PermissionFlagsBits, Routes } from 'discord-api-types/v10'
import { hasPermission } from './guild.mjs'
import { messageUrl, send } from './messages.mjs'
import { parseWhen, WHEN_HINT, ZONES } from './playtest.mjs'
import { button, clip, COLORS, isPortugueseLocale, LIMITS, plainText, row, say } from './theme.mjs'

const HOUR = 3_600_000
const MAX_OPEN = 2
const MAX_WAITING = 10
const MAX_DAYS = 90
/** After this, the card is closed by itself. */
const LASTS = 6 * HOUR
const UNKNOWN = new Set([10003, 10008])
const LOUNGES = { en: 'keepers-lounge', pt: 'salao-dos-guardioes' }
const LANGUAGES = { en: 'English', pt: 'Português', both: 'English · Português' }

const people = (ids) => ids.map((id) => `<@${id}>`).join(', ')
const secondsOf = (time) => Math.floor(time / 1000)

export function buildTable(table, isClosed = false) {
  const { title, details, system, language, owner, start, seats, players, waiting } = table
  const isFull = players.length >= seats
  return {
    embeds: [{
      title: clip(`🎲 ${title}`, LIMITS.title),
      description: [
        ...(details ? [details, ''] : []),
        `**System · Sistema:** ${system}`,
        `**Language · Idioma:** ${LANGUAGES[language]}`,
        `**When · Quando:** <t:${secondsOf(start)}:F> (<t:${secondsOf(start)}:R>)`,
        `**Keeper · Guardião:** <@${owner}>`,
        `**Seats · Lugares:** ${players.length}/${seats}${players.length ? ` · ${people(players)}` : ''}`,
        ...(waiting.length ? [`**Waiting · Na fila:** ${people(waiting)}`] : []),
        ...(isClosed ? ['', '**This table is closed. · Esta mesa está encerrada.**'] : [])
      ].join('\n'),
      color: isClosed ? COLORS.LINE_CONTROL : isFull ? COLORS.BRASS : COLORS.LAMP
    }],
    components: isClosed ? [] : [row(
      button(isFull ? 'Join the queue · Entrar na fila' : 'Take a seat · Sentar', 'table_seat:take', ButtonStyle.Success),
      button('Leave · Sair', 'table_seat:leave'),
      button('Close · Encerrar', 'table_seat:close', ButtonStyle.Danger)
    )]
  }
}

async function open(ctx) {
  const { interaction, options, rest, directory, state, respond, locale, now } = ctx
  const pt = isPortugueseLocale(locale)
  const owner = interaction.member.user.id
  const start = parseWhen(options.when, options.timezone ?? (pt ? 'America/Sao_Paulo' : 'UTC'))?.getTime()
  if (!start || start <= now() || start > now() + MAX_DAYS * 24 * HOUR) return respond.whisper(say(locale, WHEN_HINT))
  if (state.notes('tables').filter(([, table]) => table.owner === owner).length >= MAX_OPEN) {
    return respond.whisper(say(locale, { en: `You already have ${MAX_OPEN} open tables. Close one first.`, pt: `Você já tem ${MAX_OPEN} mesas abertas. Encerre uma antes.` }))
  }
  const language = options.language ?? (pt ? 'pt' : 'en')
  const name = LOUNGES[language] ?? LOUNGES[pt ? 'pt' : 'en']
  await respond.defer()
  const channel = await directory.channel(interaction.guild_id, name)
  if (!channel) return respond.edit({ content: say(locale, { en: `The server has no #${name}.`, pt: `O servidor não tem #${name}.` }) })

  const table = {
    title: clip(plainText(options.title), 200), system: clip(plainText(options.system ?? 'Call of Cthulhu'), 100), details: clip(plainText(options.details), 700),
    language, owner, start, seats: options.seats ?? 4, players: [], waiting: [], channel: channel.id
  }
  const message = await send(rest, channel.id, buildTable(table))
  await state.write('tables', message.id, table)
  // A place to talk. The table works without it
  const thread = await rest.post(Routes.threads(channel.id, message.id), { body: { name: clip(options.title, LIMITS.threadName), auto_archive_duration: 10080 } }).catch((error) => {
    ctx.warn('A table has no thread:', error.message)
  })
  if (thread?.id && state.note('tables', message.id)) await state.write('tables', message.id, { ...state.note('tables', message.id), thread: thread.id })
  await respond.edit({ content: say(locale, { en: `Your table is open: ${messageUrl(interaction.guild_id, channel.id, message.id)}`, pt: `A sua mesa está aberta: ${messageUrl(interaction.guild_id, channel.id, message.id)}` }) })
}

const call = (rest, table, ids, text) => send(rest, table.thread ?? table.channel, { content: `${people(ids)} ${text}`, allowed_mentions: { users: ids } })

async function press(ctx) {
  const { interaction, args: [action], rest, state, respond, locale } = ctx
  const { id } = interaction.message
  const table = state.note('tables', id)
  if (!table) return respond.update({ components: [] })
  const user = interaction.member.user.id
  const tell = (text) => respond.whisper(say(locale, text))

  if (action === 'close') {
    if (user !== table.owner && !hasPermission(interaction, PermissionFlagsBits.ManageMessages)) return tell({ en: 'Only who opened the table, or a Maintainer, can close it.', pt: 'Só quem abriu a mesa, ou um Maintainer, pode encerrá-la.' })
    await state.erase('tables', id)
    await respond.update(buildTable(table, true))
    const others = [...table.players, ...table.waiting]
    if (others.length) await call(rest, table, others, 'This table was closed before the session. · Esta mesa foi encerrada antes da sessão.')
    return
  }

  const isIn = table.players.includes(user) || table.waiting.includes(user)
  if (action === 'take') {
    if (user === table.owner) return tell({ en: 'You are the Keeper of this table.', pt: 'Você é o Guardião desta mesa.' })
    if (isIn) return tell({ en: 'You are already at this table.', pt: 'Você já está nesta mesa.' })
    const isFull = table.players.length >= table.seats
    if (isFull && table.waiting.length >= MAX_WAITING) return tell({ en: 'The queue is full too.', pt: 'A fila também está cheia.' })
    const list = isFull ? 'waiting' : 'players'
    const next = { ...table, [list]: [...table[list], user] }
    // The memory changes before the first wait: two clicks at once never take the same seat
    const saved = state.write('tables', id, next)
    await respond.update(buildTable(next))
    return saved
  }
  if (action !== 'leave' || !isIn) return tell({ en: 'You are not at this table.', pt: 'Você não está nesta mesa.' })
  const players = table.players.filter((other) => other !== user)
  const waiting = table.waiting.filter((other) => other !== user)
  const promoted = players.length < table.seats ? waiting.shift() : undefined
  const next = { ...table, players: promoted ? [...players, promoted] : players, waiting }
  const saved = state.write('tables', id, next)
  await respond.update(buildTable(next))
  await saved
  if (promoted) await call(rest, table, [promoted], 'A seat opened, and it is yours. · Vagou um lugar, e ele é seu.')
}

/** The reminder one hour before, and the end of each card. */
export async function tendTables({ rest, state, now }) {
  for (const [id, table] of state.notes('tables')) {
    try {
      if (now() >= table.start + LASTS) {
        await rest.patch(Routes.channelMessage(table.channel, id), { body: { ...buildTable(table, true), allowed_mentions: { parse: [] } } })
        await state.erase('tables', id)
      } else if (!table.isReminded && now() >= table.start - HOUR) {
        if (now() < table.start) await call(rest, table, [table.owner, ...table.players], `<t:${secondsOf(table.start)}:R>: ${table.title}`)
        // Read again: somebody may have sat down meanwhile
        if (state.note('tables', id)) await state.write('tables', id, { ...state.note('tables', id), isReminded: true })
      }
    } catch (error) {
      if (!UNKNOWN.has(error.code)) throw error
      await state.erase('tables', id)
    }
  }
}

/** The tables that still have a seat, for the board. */
export const openTables = ({ state, now, communityGuildId }) => state.notes('tables')
  .filter(([, { start, players, seats }]) => start > now() && players.length < seats)
  .toSorted(([, a], [, b]) => a.start - b.start).slice(0, 5)
  .map(([id, table]) => `- [${clip(table.title, 90)}](${messageUrl(communityGuildId, table.channel, id)}) · <t:${secondsOf(table.start)}:F> · ${table.players.length}/${table.seats}`)

const { String: STRING, Integer: INTEGER } = ApplicationCommandOptionType
export const tables = {
  commands: [{
    name: 'table', description: 'Open a table and let people take the seats', description_localizations: { 'pt-BR': 'Abre uma mesa e deixa as pessoas ocuparem os lugares' },
    options: [
      { type: STRING, name: 'title', description: 'Name of the scenario or of the campaign', description_localizations: { 'pt-BR': 'Nome do cenário ou da campanha' }, required: true, max_length: 90 },
      { type: STRING, name: 'when', description: '2027-01-15 20:00', description_localizations: { 'pt-BR': '15/01/2027 20:00' }, required: true, max_length: 20 },
      { type: INTEGER, name: 'seats', description: 'Players, without the Keeper (4 by default)', description_localizations: { 'pt-BR': 'Jogadores, sem o Guardião (4, se ficar vazio)' }, min_value: 1, max_value: 10 },
      {
        type: STRING, name: 'language', description: 'Language of the table', description_localizations: { 'pt-BR': 'Idioma da mesa' },
        choices: Object.entries(LANGUAGES).map(([value, name]) => ({ name, value }))
      },
      { type: STRING, name: 'system', description: 'Call of Cthulhu, if you leave it out', description_localizations: { 'pt-BR': 'Call of Cthulhu, se ficar vazio' }, max_length: 60 },
      { type: STRING, name: 'details', description: 'Tone, tools, what to bring, themes to avoid', description_localizations: { 'pt-BR': 'Clima, ferramentas, o que levar, temas a evitar' }, max_length: 600 },
      { type: STRING, name: 'timezone', description: 'Clock of that time (UTC if you leave it out)', description_localizations: { 'pt-BR': 'Fuso dessa hora (Brasília, se ficar vazio)' }, choices: ZONES.map((zone) => ({ name: zone, value: zone })) }
    ]
  }],
  onCommand: { table: open },
  onComponent: { table_seat: press }
}
