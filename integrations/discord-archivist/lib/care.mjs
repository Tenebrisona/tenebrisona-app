/** Looks after the posts of the forums: who still waits for an answer, and what went quiet. */
import { ChannelFlags, PermissionFlagsBits, Routes } from 'discord-api-types/v10'
import { isSolved, solveButton } from './community.mjs'
import { findByName, hasPermission } from './guild.mjs'
import { messageUrl, send } from './messages.mjs'
import { button, clip, COLORS, plainText, row, say } from './theme.mjs'

export const CARED_FORUMS = ['help-and-support', 'bug-reports']
const DAY = 24 * 3_600_000
const WAITING_AFTER = DAY
const QUIET_AFTER = 5 * DAY
const CLOSE_AFTER = 3 * DAY

/** When an id of Discord was made. */
export const timeOf = (id) => Number((BigInt(id) >> 22n) + 1_420_070_400_000n)

const buildWaiting = (guildId, threads) => ({
  embeds: [{
    title: 'Waiting for an answer · Esperando resposta',
    description: threads.slice(0, 15).map((thread) => `- [${clip(plainText(thread.name), 90)}](${messageUrl(guildId, thread.id, thread.id)}) · <t:${Math.floor(timeOf(thread.id) / 1000)}:R>`).join('\n') +
      (threads.length > 15 ? `\n- … +${threads.length - 15}` : ''),
    color: COLORS.SANITY_BROKEN
  }]
})

const buildQuestion = (ownerId) => ({
  content: `<@${ownerId}>`,
  allowed_mentions: { users: [ownerId] },
  embeds: [{
    title: 'Did it work? · Deu certo?',
    description: 'This post has been quiet for some days. If it is solved, press the button. If nobody writes here in 3 days, I close it, and a new message opens it again.\n\nEsta postagem está quieta há alguns dias. Se já se resolveu, aperte o botão. Se ninguém escrever aqui em 3 dias, eu a fecho, e uma mensagem nova a abre de novo.',
    color: COLORS.BRASS
  }],
  components: [row(solveButton(), button('Still open · Ainda aberto', 'archivist_quiet:open'))]
})

const CLOSED = {
  embeds: [{
    description: 'Closed because it went quiet. Write here to open it again.\nFechado por falta de resposta. Escreva aqui para abrir de novo.',
    color: COLORS.LINE_CONTROL
  }]
}

export async function tendForums({ rest, directory, state, communityGuildId: guildId, now }) {
  const [{ channels }, { threads }] = await Promise.all([directory.read(guildId), rest.get(Routes.guildActiveThreads(guildId))])
  const forums = new Map(CARED_FORUMS.map((name) => findByName(channels, name)).filter(Boolean).map((forum) => [forum.id, forum]))
  const open = threads.filter((thread) => forums.has(thread.parent_id) && !thread.thread_metadata?.locked && !thread.thread_metadata?.archived &&
    !((thread.flags ?? 0) & ChannelFlags.Pinned) && !isSolved(thread, forums.get(thread.parent_id)) &&
    // It waits for a fix, and bridge.mjs closes it
    !state.note('tracked', thread.id))
  const isActive = new Set(open.map(({ id }) => id))
  await state.erase('posts', ...state.notes('posts').map(([id]) => id).filter((id) => !isActive.has(id)))

  /** Somebody other than the author wrote there. A bot does not count. */
  const isAnswered = async (thread) => {
    const messages = await rest.get(Routes.channelMessages(thread.id), { query: new URLSearchParams({ limit: '100' }) })
    return messages.some(({ author }) => author.id !== thread.owner_id && !author.bot)
  }

  const waiting = []
  for (const thread of open) {
    let note = state.note('posts', thread.id) ?? {}
    const change = async (more) => {
      note = { ...note, ...more }
      await state.write('posts', thread.id, note)
    }
    const last = thread.last_message_id ?? thread.id
    if (note.asked && last !== note.asked) await change({ asked: undefined })
    if (note.asked) {
      if (now() - timeOf(note.asked) < CLOSE_AFTER) continue
      await send(rest, thread.id, CLOSED)
      await rest.patch(Routes.channel(thread.id), { body: { archived: true } })
      await state.erase('posts', thread.id)
      continue
    }
    const isQuiet = now() - Math.max(timeOf(last), note.keptAt ?? 0) >= QUIET_AFTER
    const isLate = now() - timeOf(thread.id) >= WAITING_AFTER && !note.isTold
    if (!note.isAnswered && (isLate || isQuiet)) {
      if (await isAnswered(thread)) await change({ isAnswered: true })
      else if (isLate) waiting.push(thread)
    }
    // A question that nobody answered is never closed for being quiet
    if (isQuiet && note.isAnswered) {
      const question = await send(rest, thread.id, buildQuestion(thread.owner_id))
      await change({ asked: question.id })
    }
  }

  if (!waiting.length) return
  const logs = await directory.channel(guildId, 'server-logs')
  if (!logs) throw new Error('The server has no #server-logs')
  await send(rest, logs.id, buildWaiting(guildId, waiting))
  for (const { id } of waiting) await state.write('posts', id, { ...state.note('posts', id), isTold: true })
}

async function keepOpen({ interaction, args: [action], rest, respond, state, now, locale }) {
  if (action !== 'open') return respond.deferUpdate()
  const thread = await rest.get(Routes.channel(interaction.channel_id))
  if (thread.owner_id !== interaction.member?.user.id && !hasPermission(interaction, PermissionFlagsBits.ManageThreads)) {
    return respond.whisper(say(locale, { en: 'Only who opened the post, or a Maintainer, can answer this.', pt: 'Só quem abriu a postagem, ou um Maintainer, pode responder isto.' }))
  }
  await state.write('posts', thread.id, { ...state.note('posts', thread.id), asked: undefined, keptAt: now() })
  await respond.update({ components: [row(solveButton())] })
}

export const care = { commands: [], onComponent: { archivist_quiet: keepOpen } }
