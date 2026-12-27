/** The context menu that approves a creation of #packs-and-voices. */
import { ApplicationCommandType, Routes } from 'discord-api-types/v10'
import { refuseOutsiders } from './announcements.mjs'
import { STEWARD_PERMISSIONS } from './guild.mjs'
import { messageUrl, send } from './messages.mjs'
import { COLORS, linkButton, plainText, row, say } from './theme.mjs'
import { voiceFileProblems } from './voices.mjs'

/** Discord takes 32 characters at most. */
export const APPROVE = 'Approve · Sound Alchemist'
export const CREATOR_ROLE = 'Sound Alchemist'
const FORUM = 'packs-and-voices'
const LICENSE = /\bCC0\b|\bCC[ -]BY[ -]4\.0\b/i
/** The limit of the app for the file of a voice. */
const MAX_VOICE_BYTES = 64 * 1024
const DISCORD_FILES = new Set(['cdn.discordapp.com', 'media.discordapp.net'])

async function readVoice({ url, size }, fetch) {
  if (size > MAX_VOICE_BYTES || !URL.canParse(url) || !DISCORD_FILES.has(new URL(url).hostname)) return ['size']
  const response = await fetch(url, { signal: AbortSignal.timeout(8000), redirect: 'error' })
  if (!response.ok) throw new Error(`Discord answered ${response.status} for an attachment`)
  try {
    return voiceFileProblems(JSON.parse((await response.text()).replace(/^\uFEFF/, '')))
  } catch {
    return ['JSON']
  }
}

/** What keeps a post from being approved, or null. */
export async function reviewPost({ thread, forum, message, fetch }) {
  // The first message of a post has the id of the post
  if (forum?.name !== FORUM || message.id !== thread.id) {
    return { en: `Use it on the first message of a post in **#${FORUM}**.`, pt: `Use na primeira mensagem de uma postagem em **#${FORUM}**.` }
  }
  if (message.author.bot) return { en: 'A bot does not take the seal.', pt: 'Um bot não recebe o selo.' }
  const tags = (forum.available_tags ?? []).filter(({ id }) => thread.applied_tags?.includes(id)).map(({ name }) => name)
  if (![message.content, thread.name, ...tags].some((text) => LICENSE.test(text ?? ''))) {
    return { en: 'The post does not say its license. Ask the author for **CC0** or **CC BY 4.0**, in the text or in a tag.', pt: 'A postagem não diz a licença. Peça à autoria **CC0** ou **CC BY 4.0**, no texto ou numa tag.' }
  }
  for (const attachment of (message.attachments ?? []).filter(({ filename }) => /\.json$/i.test(filename))) {
    const problems = await readVoice(attachment, fetch)
    if (problems.length) {
      const [file, list] = [plainText(attachment.filename), problems.join(', ')]
      return { en: `The app would refuse **${file}** (${list}). Ask the author to export it again from the Voice Creator.`, pt: `O app recusaria **${file}** (${list}). Peça à autoria para exportar de novo pelo Criador de Vozes.` }
    }
  }
  return null
}

const SEAL = {
  embeds: [{
    title: 'Sealed by the Archivists · Selado pelos Arquivistas',
    description: `This creation was reviewed, and its author now carries the **${CREATOR_ROLE}** seal.\nEsta criação foi revisada, e quem a fez agora tem o selo **${CREATOR_ROLE}**.`,
    color: COLORS.SUCCESS_PATINA
  }]
}

const buildHighlight = (text, { thread, authorId, url }) => ({
  embeds: [{ title: plainText(thread.name), url, description: text.replace('{author}', `<@${authorId}>`), color: COLORS.SANITY_BROKEN }],
  components: [row(linkButton('Open · Abrir', url))]
})
const LOUNGES = {
  'keepers-lounge': 'A new creation in the archives, by {author}. Take it to your next session, and tell them how it went.',
  'salao-dos-guardioes': 'Uma nova criação nos arquivos, de {author}. Leve para a sua próxima sessão e conte como foi.'
}

async function approve(ctx) {
  const { interaction, rest, directory, respond, locale, state, fetch, once } = ctx
  if (await refuseOutsiders(ctx)) return
  await respond.defer()
  const { guild_id: guildId, data } = interaction
  const message = data.resolved.messages[data.target_id]
  const thread = await rest.get(Routes.channel(interaction.channel_id))
  const forum = thread.parent_id ? await rest.get(Routes.channel(thread.parent_id)) : null

  if (state.has('approved', thread.id)) return respond.edit({ content: say(locale, { en: 'This creation already has the seal.', pt: 'Esta criação já tem o selo.' }) })
  const problem = await reviewPost({ thread, forum, message, fetch })
  if (problem) return respond.edit({ content: say(locale, problem) })
  const role = await directory.role(guildId, CREATOR_ROLE)
  if (!role) return respond.edit({ content: say(locale, { en: `The server has no **${CREATOR_ROLE}** seal.`, pt: `O servidor não tem o selo **${CREATOR_ROLE}**.` }) })
  // Two people of the team may approve at the same time
  if (!once(`approve:${thread.id}`)) return respond.edit({ content: say(locale, { en: 'Somebody is approving it right now.', pt: 'Alguém está aprovando agora mesmo.' }) })

  try {
    await rest.put(Routes.guildMemberRole(guildId, message.author.id, role.id))
    await send(rest, thread.id, SEAL)
  } catch (error) {
    once.forget(`approve:${thread.id}`)
    ctx.warn('An approval failed:', error.message)
    return respond.edit({ content: say(locale, { en: 'Discord did not let me give the seal. Check that my role is above it, that the author is still here and that the post is open.', pt: 'O Discord não me deixou dar o selo. Confira se o meu cargo está acima dele, se a pessoa continua aqui e se a postagem está aberta.' }) })
  }
  await state.add('approved', thread.id)

  const url = messageUrl(guildId, thread.id, message.id)
  const missed = []
  for (const [name, text] of Object.entries(LOUNGES)) {
    try {
      const lounge = await directory.channel(guildId, name)
      await send(rest, lounge.id, buildHighlight(text, { thread, authorId: message.author.id, url }))
    } catch (error) {
      ctx.warn(`The highlight in #${name} failed:`, error.message)
      missed.push(`#${name}`)
    }
  }
  await respond.edit({
    content: say(locale, { en: `<@${message.author.id}> now carries **${CREATOR_ROLE}**.`, pt: `<@${message.author.id}> agora tem **${CREATOR_ROLE}**.` }) +
      (missed.length ? ` ${say(locale, { en: 'The highlight did not go out in', pt: 'O destaque não saiu em' })} ${missed.join(', ')}.` : '')
  })
}

export const curation = {
  commands: [{ type: ApplicationCommandType.Message, name: APPROVE, name_localizations: { 'pt-BR': 'Aprovar · Sound Alchemist' }, default_member_permissions: STEWARD_PERMISSIONS }],
  onCommand: { [APPROVE]: approve }
}
