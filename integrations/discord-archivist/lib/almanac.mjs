/** What the bot writes on its own calendar: the announcement of a release, the board, the week and the table. */
import { GuildScheduledEventStatus, Routes } from 'discord-api-types/v10'
import { PINGS } from './announcements.mjs'
import { mention, send } from './messages.mjs'
import { TABLE_CHANNEL } from './playtest.mjs'
import { announceRelease } from './releases.mjs'
import { openTables } from './tables.mjs'
import { APP_REPO, APP_URL, clip, COLORS, linkButton, plainText, row, siteUrl } from './theme.mjs'

const MINUTE = 60_000
const HOUR = 60 * MINUTE
const DAY = 24 * HOUR
/** An event that ended before this had nobody in it. */
const REAL_SESSION = 30 * MINUTE

/** The release workflow speaks first. The bot only comes after it, and posts just what is missing. */
const HERALD_WAITS = 20 * MINUTE
const HERALD_GIVES_UP = 7 * DAY

export async function heraldRelease({ rest, directory, state, communityGuildId: guildId, fetch, now, log = console.log }) {
  const latest = state.note('latest', APP_REPO)
  if (!latest || state.note('announced', APP_REPO)?.tag === latest.tag) return
  const age = now() - Date.parse(latest.at)
  if (age < HERALD_WAITS) return
  if (age < HERALD_GIVES_UP) {
    const [english, portuguese] = await Promise.all(['CHANGELOG.md', 'CHANGELOG.pt-BR.md'].map(async (file) => {
      const response = await fetch(`https://raw.githubusercontent.com/${APP_REPO}/${latest.tag}/${file}`, { signal: AbortSignal.timeout(15_000) })
      if (!response.ok) throw new Error(`GitHub answered ${response.status} for ${file}`)
      return response.text()
    }))
    await announceRelease({ rest, directory, guildId, tag: latest.tag, changelogs: { english, portuguese }, log })
  }
  await state.write('announced', APP_REPO, { tag: latest.tag })
}

const eventUrl = (guildId, id) => `https://discord.com/events/${guildId}/${id}`
const secondsOf = (date) => Math.floor(Date.parse(date) / 1000)

/** The reminder, the start, the end and the thanks of each event that `/playtest` made. */
export async function tendPlaytests({ rest, directory, state, communityGuildId: guildId, now }) {
  const tables = state.notes('playtests')
  if (!tables.length) return
  const events = new Map((await rest.get(Routes.guildScheduledEvents(guildId))).map((event) => [event.id, event]))
  const setStatus = (id, status) => rest.patch(Routes.guildScheduledEvent(guildId, id), { body: { status } })
  const thank = async (id, title, { openedAt }) => {
    const tales = now() - openedAt >= REAL_SESSION && await directory.channel(guildId, 'session-tales')
    if (tales) {
      await send(rest, tales.id, {
        embeds: [{
          title: clip(`After the session · Depois da sessão: ${plainText(title)}`, 250),
          description: 'How did the night go? Tell it here: what sounded right, what got in the way, and what you would change.\n\nComo foi a noite? Conte aqui: o que soou bem, o que atrapalhou e o que você mudaria.',
          color: COLORS.BRASS
        }]
      })
    }
    await state.erase('playtests', id)
  }

  for (const [id, note] of tables) {
    const event = events.get(id)
    if (!event) {
      // Discord takes the event out of the list when somebody ends it, and also when somebody cancels it
      if (note.openedAt) await thank(id, note.title, note)
      else await state.erase('playtests', id)
      continue
    }
    const start = Date.parse(event.scheduled_start_time)
    if (event.status === GuildScheduledEventStatus.Active) {
      if (event.scheduled_end_time && now() >= Date.parse(event.scheduled_end_time)) {
        await setStatus(id, GuildScheduledEventStatus.Completed)
        await thank(id, event.name, { openedAt: note.openedAt ?? start })
      } else if (!note.openedAt) await state.write('playtests', id, { ...note, openedAt: now() })
    } else if (event.scheduled_end_time && now() >= Date.parse(event.scheduled_end_time)) {
      // The bot was away the whole time. Discord takes it out of the calendar
      await state.erase('playtests', id)
    } else if (now() >= start) {
      await setStatus(id, GuildScheduledEventStatus.Active)
      await state.write('playtests', id, { ...note, openedAt: now() })
    } else if (start - now() <= HOUR && !note.isReminded) {
      const channel = await directory.channel(guildId, note.channel)
      const role = PINGS[note.ping] ? await directory.role(guildId, PINGS[note.ping]) : undefined
      if (channel) {
        await send(rest, channel.id, {
          ...mention(role),
          embeds: [{
            title: clip(`Soon · Já vai começar: ${plainText(event.name)}`, 250), url: eventUrl(guildId, id),
            description: `<t:${secondsOf(event.scheduled_start_time)}:R> · ${TABLE_CHANNEL}`, color: COLORS.LAMP
          }],
          components: [row(linkButton('See the event · Ver o evento', eventUrl(guildId, id)))]
        })
      }
      await state.write('playtests', id, { ...note, isReminded: true })
    }
  }
}

const upcoming = async ({ rest, communityGuildId, now }) =>
  (await rest.get(Routes.guildScheduledEvents(communityGuildId)))
    .filter(({ status, scheduled_start_time: start }) => status === GuildScheduledEventStatus.Active || (status === GuildScheduledEventStatus.Scheduled && Date.parse(start) > now()))
    .toSorted((a, b) => a.scheduled_start_time.localeCompare(b.scheduled_start_time)).slice(0, 3)
const eventLine = (guildId) => (event) => `- [${clip(plainText(event.name), 90)}](${eventUrl(guildId, event.id)}) · <t:${secondsOf(event.scheduled_start_time)}:F>`

export function buildBoard({ latest, events, guildId, tables: seats = [] }) {
  const tables = events.map(eventLine(guildId)).join('\n')
  return {
    embeds: [{
      title: 'The state of the archives · O estado dos arquivos',
      description: [
        ...(latest ? [`**Latest version · Última versão:** [${plainText(latest.tag)}](${APP_URL}/releases/tag/${latest.tag}) · <t:${secondsOf(latest.at)}:D>`, ''] : []),
        '**Next tables · Próximas mesas**',
        tables || 'None on the calendar yet. · Nenhuma marcada ainda.',
        ...(seats.length ? ['', '**Open seats · Lugares abertos**', ...seats] : [])
      ].join('\n'),
      color: COLORS.LAMP,
      footer: { text: 'The Archivist keeps this message up to date. · O Arquivista mantém esta mensagem em dia.' }
    }],
    components: [row(
      linkButton('Download · Baixar', siteUrl('/download/')), linkButton('Manual (EN)', siteUrl('/docs/first-minutes/')),
      linkButton('Manual (PT-BR)', siteUrl('/docs/first-minutes/', true)), linkButton('GitHub', APP_URL)
    )]
  }
}

const UNKNOWN_MESSAGE = 10008

/** One pinned message that is edited, so that nobody is called and the channel does not grow. */
export async function keepBoard(ctx) {
  const { rest, directory, state, communityGuildId: guildId } = ctx
  const board = buildBoard({ latest: state.note('latest', APP_REPO), events: await upcoming(ctx), guildId, tables: openTables(ctx) })
  const text = JSON.stringify(board)
  const note = state.note('board', 'message')
  if (note?.text === text) return
  const channel = await directory.channel(guildId, 'welcome-and-rules')
  if (!channel) throw new Error('The server has no #welcome-and-rules')
  let id = note?.id
  if (id) {
    await rest.patch(Routes.channelMessage(channel.id, id), { body: { ...board, allowed_mentions: { parse: [] } } }).catch((error) => {
      if (error.code !== UNKNOWN_MESSAGE) throw error
      id = undefined
    })
  }
  if (!id) {
    ({ id } = await send(rest, channel.id, board))
    // Remembered before the pin: without it, a refusal would post another one in each round
    await state.write('board', 'message', { id, text })
    await rest.put(Routes.channelMessagesPin(channel.id, id))
  }
  await state.write('board', 'message', { id, text })
}

/** Monday, 15:00 UTC: noon in Brasília. */
export function nextDigest(after) {
  const date = new Date(after)
  date.setUTCHours(15, 0, 0, 0)
  while (date.getUTCDay() !== 1 || date.getTime() <= after) date.setUTCDate(date.getUTCDate() + 1)
  return date.getTime()
}

const DIGEST = [
  { channel: 'keepers-lounge', title: 'The week in the archives', releases: 'New versions', packs: 'New packs and voices', merges: (n) => `${n} ${n === 1 ? 'change' : 'changes'} went into the project.`, solved: (n) => `${n} ${n === 1 ? 'case' : 'cases'} solved in the forums.`, sealed: 'Sealed by the table', next: 'Next tables', read: 'read it' },
  { channel: 'salao-dos-guardioes', title: 'A semana nos arquivos', releases: 'Versões novas', packs: 'Packs e vozes novos', merges: (n) => (n === 1 ? '1 mudança entrou no projeto.' : `${n} mudanças entraram no projeto.`), solved: (n) => (n === 1 ? '1 caso resolvido nos fóruns.' : `${n} casos resolvidos nos fóruns.`), sealed: 'Selados pela mesa', next: 'Próximas mesas', read: 'ler' }
]

export function buildDigest(words, week, events, guildId) {
  const of = (kind) => week.filter((item) => item.kind === kind)
  const total = (kind) => of(kind).reduce((sum, { count = 1 }) => sum + count, 0)
  const links = (items) => items.slice(0, 6).map(({ title, url }) => `- [${clip(plainText(title ?? words.read), 90)}](${url})`)
  const section = (title, lines) => (lines.length ? [`**${title}**\n${lines.join('\n')}`] : [])
  return {
    embeds: [{
      title: words.title,
      description: [
        ...section(words.releases, links(of('release'))),
        ...section(words.packs, links(of('pack'))),
        ...section(words.sealed, links(of('sealed'))),
        [...(total('merge') ? [words.merges(total('merge'))] : []), ...(total('solved') ? [words.solved(total('solved'))] : [])].join('\n'),
        ...section(words.next, events.map(eventLine(guildId)))
      ].filter(Boolean).join('\n\n'),
      color: COLORS.BRASS
    }]
  }
}

/** One message a week in each lounge, and none when nothing happened. */
export async function writeDigest(ctx) {
  const { rest, directory, state, communityGuildId: guildId, now } = ctx
  const last = state.note('digest', 'last')
  if (!last) return state.write('digest', 'last', { at: now(), sent: [] })
  if (now() < nextDigest(last.at)) return
  const entries = state.notes('week')
  if (entries.length) {
    const events = await upcoming(ctx)
    const sent = [...last.sent]
    for (const words of DIGEST.filter(({ channel }) => !sent.includes(channel))) {
      const channel = await directory.channel(guildId, words.channel)
      if (!channel) continue
      await send(rest, channel.id, buildDigest(words, entries.map(([, item]) => item), events, guildId))
      sent.push(words.channel)
      await state.write('digest', 'last', { ...last, sent })
    }
  }
  await state.erase('week', ...entries.map(([id]) => id))
  await state.write('digest', 'last', { at: now(), sent: [] })
}
