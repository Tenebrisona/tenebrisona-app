/** Links, roles, forums and arrivals: the everyday work of the server. */
import { ApplicationCommandOptionType, PermissionFlagsBits, Routes } from 'discord-api-types/v10'
import { guess } from './diagnose.mjs'
import { hasPermission } from './guild.mjs'
import { send } from './messages.mjs'
import { APP_URL, button, clip, COLORS, EPHEMERAL, isPortugueseLocale, linkButton, LIMITS, plainText, row, say, siteUrl } from './theme.mjs'

const guide = (path) => ({ en: `${APP_URL}/blob/main/${path}.md`, pt: `${APP_URL}/blob/main/${path}.pt-BR.md` })
const page = (path) => ({ en: siteUrl(path), pt: siteUrl(path, true) })

export const MANUAL_CHAPTERS = Object.freeze({
  'first-minutes': {
    title: { en: 'First Minutes Behind the Screen', pt: 'Primeiros minutos atrás do escudo' },
    summary: { en: 'Prep, Live and Liber Azathoth, up to your first investigation.', pt: 'Preparo, Ao Vivo e Liber Azathoth, até a sua primeira investigação.' },
    url: page('/docs/first-minutes/')
  },
  'audio-routing': {
    title: { en: 'Two Outputs and the Discord Bot', pt: 'Duas saídas e o bot do Discord' },
    summary: { en: 'One sound for the table and another for the Keeper, and a bot of yours that plays in stereo in a call.', pt: 'Um som para a mesa e outro para o Guardião, e um bot seu que toca em estéreo na chamada.' },
    url: page('/docs/audio-routing/')
  },
  'table-headphones': {
    title: { en: 'Table Headphones', pt: 'Fones da Mesa' },
    summary: { en: 'Each player reads a QR code and hears alone the whispers and the bouts of their investigator.', pt: 'Cada jogador lê um QR Code e ouve só ele os sussurros e os surtos do seu investigador.' },
    url: page('/docs/table-headphones/')
  },
  'foundry-vtt': {
    title: { en: 'Foundry VTT Module', pt: 'Módulo do Foundry VTT' },
    summary: { en: 'Sanity, bouts, combat, chases, maps with a Scene, buttons in Journals and private sounds.', pt: 'Sanidade, surtos, combate, perseguições, mapas com Cena, botões em Diários e sons privados.' },
    url: guide('integrations/foundry-tenebrisona/README')
  },
  'voices': {
    title: { en: 'Voices of the Keeper', pt: 'Vozes do Guardião' },
    summary: { en: 'The native voices, the Voice Creator and the outputs.', pt: 'As vozes nativas, o Criador de Vozes e as saídas.' },
    url: guide('docs/guide/voices-and-outputs')
  },
  'packs-and-voices': {
    title: { en: 'Packs and Voices of the Community', pt: 'Packs e vozes da comunidade' },
    summary: { en: 'Free voices to hear in the browser and take to the app, and how to share yours.', pt: 'Vozes livres para ouvir no navegador e levar para o app, e como compartilhar as suas.' },
    url: page('/packs/')
  }
})

/** The pinned panel of the server has these ids: do not change them. */
export const SELF_ROLES = Object.freeze([
  { id: 'keeper', roleName: 'Keeper', label: '🕯️ Keeper / Guardião', style: 2 },
  { id: 'pt', roleName: '🇧🇷 Português', label: '🇧🇷 Português', style: 2 },
  { id: 'en', roleName: '🌐 English', label: '🌐 English', style: 2 },
  { id: 'releases', roleName: '🔔 Releases', label: '🔔 Releases', style: 1 },
  { id: 'packs', roleName: '🔔 Packs & Voices', label: '🔔 Packs & Voices', style: 1 },
  { id: 'playtests', roleName: '🔔 Playtests', label: '🔔 Playtests', style: 1 }
])

export function buildRolesPanel(locale) {
  const buttons = SELF_ROLES.map(({ id, label, style }) => button(label, `archivist_role:${id}`, style))
  return {
    embeds: [{
      title: say(locale, { en: 'Seals and notices · Selos e avisos', pt: 'Selos e avisos · Seals and notices' }),
      description: say(locale, {
        en: 'Press a seal to **take it or give it back**: what you are at the table, your language, and the notices you want. Nobody here uses `@everyone`.',
        pt: 'Aperte um selo para **pegar ou devolver**: o que você é na mesa, o seu idioma e os avisos que quer receber. Aqui ninguém usa `@everyone`.'
      }),
      color: COLORS.BRASS
    }],
    components: [row(...buttons.slice(0, 3)), row(...buttons.slice(3))]
  }
}

export function buildDownload(locale) {
  const pt = isPortugueseLocale(locale)
  return {
    embeds: [{
      title: say(locale, { en: 'Download Tenebrisona', pt: 'Baixar o Tenebrisona' }),
      url: siteUrl('/download/', pt),
      description: say(locale, {
        en: 'Free and open source (Apache-2.0). No account, and everything stays on your computer.\n\nThe installer is not signed, so Windows SmartScreen warns about an unknown publisher. Compare the file with `SHA256SUMS.txt`, and then use **More info > Run anyway**.',
        pt: 'Grátis e de código aberto (Apache-2.0). Sem conta, e tudo fica no seu computador.\n\nO instalador não tem assinatura, e o Windows SmartScreen avisa que o editor é desconhecido. Compare o arquivo com o `SHA256SUMS.txt` e use **Mais informações > Executar assim mesmo**.'
      }),
      color: COLORS.LAMP
    }],
    components: [row(
      linkButton(say(locale, { en: 'Download', pt: 'Baixar' }), siteUrl('/download/', pt)),
      linkButton('GitHub Releases', `${APP_URL}/releases`),
      linkButton('SHA256SUMS.txt', `${APP_URL}/releases/latest/download/SHA256SUMS.txt`)
    )]
  }
}

export function buildManual(locale, id) {
  const { title, summary, url } = MANUAL_CHAPTERS[id] ?? MANUAL_CHAPTERS['first-minutes']
  return {
    embeds: [{ title: say(locale, title), url: say(locale, url), description: say(locale, summary), color: COLORS.BRASS }],
    components: [row(linkButton('English', url.en), linkButton('Português', url.pt))]
  }
}

export const buildPackCheck = (locale) => ({
  flags: EPHEMERAL,
  embeds: [{
    title: say(locale, { en: 'Before you post in #packs-and-voices', pt: 'Antes de publicar em #packs-and-voices' }),
    description: say(locale, {
      en: '1. **License:** only **CC0** or **CC BY 4.0**, written in the post.\n2. **Origin:** the source and the author of each audio file.\n3. **Nothing commercial:** no sound from films, games or albums, and no text from the rulebooks.\n4. **Format:** a voice is the `.json` that the Voice Creator exports. A pack brings a `README` with the credits.',
      pt: '1. **Licença:** só **CC0** ou **CC BY 4.0**, escrita na postagem.\n2. **Origem:** a fonte e a autoria de cada arquivo de áudio.\n3. **Nada comercial:** nenhum som de filmes, jogos ou discos, e nenhum texto dos livros.\n4. **Formato:** uma voz é o `.json` que o Criador de Vozes exporta. Um pack traz um `README` com os créditos.'
    }),
    color: COLORS.BRASS
  }]
})

const SOLVED = /solved|resolvido/i
export const solveButton = () => button('✅ Mark as Solved · Resolvido', 'archivist_thread:solve', 3)
const solvedTag = (forum) => forum?.available_tags?.find(({ name }) => SOLVED.test(name))
export const isSolved = (thread, forum) => thread.name.startsWith('✅') || Boolean(thread.applied_tags?.includes(solvedTag(forum)?.id))

/** Both languages, because nobody knows yet who will read the post. */
const FORUM_NOTES = {
  'help-and-support': {
    embeds: [{
      title: 'A note from the Archivist · Nota do Arquivista',
      description: 'Tell us your **system**, the **version of Tenebrisona** and what you use (two outputs, Discord bot, Foundry VTT, phones). `/diagnose` goes through the usual problems.\n\nConte o seu **sistema**, a **versão do Tenebrisona** e o que você usa (duas saídas, bot do Discord, Foundry VTT, celulares). O `/diagnose` percorre os problemas comuns.',
      color: COLORS.BRASS
    }],
    components: [row(solveButton())]
  },
  'packs-and-voices': {
    embeds: [{
      title: 'A note on licenses · Nota sobre licenças',
      description: 'Thank you for sharing. Say the **license (`CC0` or `CC BY 4.0`)** and the **author and source** of each audio file. The `.json` of a voice only has settings.\n\nObrigado por compartilhar. Diga a **licença (`CC0` ou `CC BY 4.0`)** e a **autoria e a fonte** de cada arquivo de áudio. O `.json` de uma voz só tem ajustes.',
      color: COLORS.LAMP
    }]
  },
  'bug-reports': {
    embeds: [{
      title: 'What helps to find a bug · O que ajuda a achar um defeito',
      description: `Your **system**, the **version**, the **steps** to see it again, and if you were in **Prep** or **Live**.\nO seu **sistema**, a **versão**, os **passos** para ver de novo, e se você estava no **Preparo** ou no **Ao Vivo**.\n\nGitHub: ${APP_URL}/issues`,
      color: COLORS.SANITY_BROKEN
    }],
    components: [row(solveButton())]
  }
}
export const buildForumNote = (channelName) => FORUM_NOTES[channelName] ?? null

async function toggleRole({ interaction, args: [key], rest, directory, respond, locale }) {
  const spec = SELF_ROLES.find(({ id }) => id === key)
  if (!spec || !interaction.member) return respond.deferUpdate()
  const { guild_id: guildId, member } = interaction
  const role = await directory.role(guildId, spec.roleName)
  if (!role) return respond.whisper(say(locale, { en: `The server has no **${spec.roleName}** seal. Tell a Maintainer.`, pt: `O servidor não tem o selo **${spec.roleName}**. Avise um Maintainer.` }))
  await respond.defer()
  const route = Routes.guildMemberRole(guildId, member.user.id, role.id)
  const had = member.roles.includes(role.id)
  await (had ? rest.delete(route) : rest.put(route))
  await respond.edit({ content: had
    ? say(locale, { en: `You gave back **${role.name}**.`, pt: `Você devolveu **${role.name}**.` })
    : say(locale, { en: `You now carry **${role.name}**.`, pt: `Você agora tem **${role.name}**.` }) })
}

/** Marks a post as solved, in its name and with the tag of the forum. */
export async function closeCase(rest, thread, forum) {
  const solved = solvedTag(forum)
  await rest.patch(Routes.channel(thread.id), {
    body: {
      ...(solved && { applied_tags: [...new Set([solved.id, ...(thread.applied_tags ?? [])])].slice(0, 5) }),
      name: thread.name.startsWith('✅') ? thread.name : clip(`✅ ${thread.name}`, LIMITS.threadName)
    }
  })
}

async function solveThread({ interaction, args: [action], rest, respond, locale, state }) {
  if (action !== 'solve' || !interaction.guild_id) return respond.deferUpdate()
  const thread = await rest.get(Routes.channel(interaction.channel_id))
  const isAuthor = thread.owner_id === interaction.member?.user.id
  if (!isAuthor && !hasPermission(interaction, PermissionFlagsBits.ManageThreads | PermissionFlagsBits.ManageMessages)) {
    return respond.whisper(say(locale, { en: 'Only who opened the post, or a Maintainer, can mark it as solved.', pt: 'Só quem abriu a postagem, ou um Maintainer, pode marcá-la como resolvida.' }))
  }
  // The first answer, before the slow part. Changing the tags of a post has a strict rate limit in Discord
  await respond.reply({ content: '✅ Case closed: **Solved** · Caso encerrado: **Resolvido**' })
  await closeCase(rest, thread, await rest.get(Routes.channel(thread.parent_id)))
  await state.write('week', `solved:${thread.id}`, { kind: 'solved' })
}

const FORUM_DELAY_MS = 1200

const WEEK_MINUTES = 7 * 24 * 60

/** Discord refuses an answer to a post whose first message is still on the way. */
export async function greetThread(thread, { rest, directory, botId, warn, wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms)) }) {
  if (!thread.newly_created || !thread.guild_id || thread.owner_id === botId) return
  const parent = (await directory.read(thread.guild_id)).channels.find(({ id }) => id === thread.parent_id)
  const note = buildForumNote(parent?.name)
  if (!note) return
  await wait(FORUM_DELAY_MS)
  const clue = note.components ? guess(thread.name) : null
  await send(rest, thread.id, clue
    ? {
        embeds: [...note.embeds, { title: 'This may be it · Pode ser isto', description: `${clue.name.en}\n${clue.name.pt}`, color: COLORS.LAMP }],
        components: [row(clue.button, solveButton())]
      }
    : note)
  // Otherwise Discord would hide the post before anybody could look after it
  if (note.components) await rest.patch(Routes.channel(thread.id), { body: { auto_archive_duration: WEEK_MINUTES } }).catch((error) => warn('Could not keep a post open for a week:', error.message))
}

export async function welcomeMember({ guild_id: guildId, user }, { rest, directory, warn }) {
  const role = await directory.role(guildId, user.bot ? 'Automaton' : 'Keeper')
  let isGiven = false
  if (role) {
    await rest.put(Routes.guildMemberRole(guildId, user.id, role.id)).then(() => { isGiven = true }, (error) => warn('Could not give a role to a new member:', error.message))
  }
  const logs = await directory.channel(guildId, 'server-logs')
  if (!logs) return
  await send(rest, logs.id, {
    embeds: [{
      title: user.bot ? 'An automaton was connected · Um autômato foi ligado' : 'Someone came in · Alguém chegou',
      description: `<@${user.id}> (${plainText(user.username)})${isGiven ? ` · **${role.name}**` : ''}`,
      color: user.bot ? COLORS.LINE_CONTROL : COLORS.BRASS,
      timestamp: new Date().toISOString()
    }]
  })
}

/** Posts and pins the panel once in #welcome-and-rules. */
export async function postRolesPanel(guildId, { rest, directory, botId, log }) {
  const welcome = await directory.channel(guildId, 'welcome-and-rules')
  if (!welcome) return log('There is no #welcome-and-rules for the panel of seals.')
  const recent = await rest.get(Routes.channelMessages(welcome.id), { query: new URLSearchParams({ limit: '50' }) })
  if (recent.some((message) => message.author?.id === botId && JSON.stringify(message.components ?? []).includes('archivist_role:'))) {
    return log('The panel of seals is already in #welcome-and-rules.')
  }
  const { id } = await send(rest, welcome.id, buildRolesPanel('en-US'))
  await rest.put(Routes.channelMessagesPin(welcome.id, id))
  log('The panel of seals is in #welcome-and-rules.')
}

export const community = {
  commands: [
    { name: 'download', description: 'Where to get Tenebrisona, and how to check the file', description_localizations: { 'pt-BR': 'Onde baixar o Tenebrisona e como conferir o arquivo' } },
    {
      name: 'manual', description: 'Open a chapter of the Keeper’s manual', description_localizations: { 'pt-BR': 'Abre um capítulo do Manual do Guardião' },
      options: [{
        type: ApplicationCommandOptionType.String, name: 'chapter', description: 'Subject', description_localizations: { 'pt-BR': 'Assunto' }, required: true,
        choices: Object.entries(MANUAL_CHAPTERS).map(([value, { title }]) => ({ name: title.en, name_localizations: { 'pt-BR': title.pt }, value }))
      }]
    },
    { name: 'pack-check', description: 'What to check before you share a pack or a voice', description_localizations: { 'pt-BR': 'O que conferir antes de compartilhar um pack ou uma voz' } },
    { name: 'roles', description: 'Choose your seals, your language and your notices', description_localizations: { 'pt-BR': 'Escolha os seus selos, o seu idioma e os seus avisos' } }
  ],
  onCommand: {
    download: ({ respond, locale }) => respond.reply(buildDownload(locale)),
    manual: ({ respond, locale, options }) => respond.reply(buildManual(locale, options.chapter)),
    'pack-check': ({ respond, locale }) => respond.reply(buildPackCheck(locale)),
    roles: ({ respond, locale }) => respond.reply({ flags: EPHEMERAL, ...buildRolesPanel(locale) })
  },
  onComponent: { archivist_role: toggleRole, archivist_thread: solveThread }
}
