/**
 * Looks at the server the way Discord does before it accepts a message: which permissions the bot has in each channel,
 * and which roles and tags exist. `/health` shows it, and the bot tells the team when something changes.
 */
import { OverwriteType, PermissionFlagsBits as P, Routes } from 'discord-api-types/v10'
import { PINGS, refuseOutsiders } from './announcements.mjs'
import { SELF_ROLES } from './community.mjs'
import { CREATOR_ROLE } from './curation.mjs'
import { findByName, STEWARD_PERMISSIONS } from './guild.mjs'
import { send } from './messages.mjs'
import { TABLE_CHANNEL } from './playtest.mjs'
import { button, clip, COLORS, LIMITS, row, say } from './theme.mjs'

const LOGS = 'server-logs'
const WRITE = P.ViewChannel | P.SendMessages | P.EmbedLinks
const FORUM = WRITE | P.SendMessagesInThreads | P.ReadMessageHistory | P.ManageThreads

const NEEDS = {
  announcements: WRITE | P.ReadMessageHistory,
  changelog: WRITE | P.ReadMessageHistory,
  'github-feed': WRITE,
  [LOGS]: WRITE,
  'keepers-lounge': WRITE,
  'salao-dos-guardioes': WRITE,
  'open-source-dev': WRITE,
  'welcome-and-rules': WRITE | P.ReadMessageHistory | P.PinMessages,
  'session-tales': WRITE | P.ReadMessageHistory,
  'soundcraft-and-scenes': P.ViewChannel | P.ReadMessageHistory,
  'help-and-support': FORUM,
  'bug-reports': FORUM,
  'packs-and-voices': FORUM,
  [TABLE_CHANNEL]: P.ViewChannel | P.Connect | P.CreateEvents,
  'sealed-archive': WRITE
}
/** The Sealed Archive uses the lounge until it has its own channel, and bugs can go to the forum of help. */
const OPTIONAL = new Set(['sealed-archive', 'bug-reports'])

/** The roles that people get. The ones of the team are never made by the bot. */
const GIVEN_ROLES = [...SELF_ROLES.map(({ roleName }) => roleName), CREATOR_ROLE, 'Automaton']

export const SOLVED_TAG = '✅ Solved · Resolvido'
const TAGS = {
  'help-and-support': [[/solved|resolvido/i, SOLVED_TAG]],
  'bug-reports': [[/solved|resolvido/i, SOLVED_TAG]],
  'packs-and-voices': ['Voice Preset', 'Sound Pack', 'CC0', 'CC BY 4.0'].map((name) => [name, name])
}
const MAX_TAGS = 20

const PERMISSION_NAMES = [
  [P.ViewChannel, 'View Channel', 'Ver canal'], [P.SendMessages, 'Send Messages', 'Enviar mensagens'], [P.EmbedLinks, 'Embed Links', 'Inserir links'],
  [P.ReadMessageHistory, 'Read Message History', 'Ver histórico de mensagens'], [P.PinMessages, 'Pin Messages', 'Fixar mensagens'],
  [P.SendMessagesInThreads, 'Send Messages in Threads', 'Enviar mensagens em tópicos'], [P.ManageThreads, 'Manage Threads', 'Gerenciar tópicos'],
  [P.Connect, 'Connect', 'Conectar'], [P.CreateEvents, 'Create Events', 'Criar eventos'], [P.ManageRoles, 'Manage Roles', 'Gerenciar cargos'],
  [P.ManageChannels, 'Manage Channels', 'Gerenciar canais'], [P.ManageGuild, 'Manage Server', 'Gerenciar servidor']
]
const ALL = Object.values(P).reduce((sum, bit) => sum | bit, 0n)
const namesOf = (bits, locale) => PERMISSION_NAMES.filter(([bit]) => bits & bit).map(([, en, pt]) => say(locale, { en, pt })).join(', ')

/** What a member may do in the whole server. */
export function serverPermissions(roles, memberRoles, guildId) {
  const own = roles.filter(({ id }) => id === guildId || memberRoles.includes(id))
  const bits = own.reduce((sum, { permissions }) => sum | BigInt(permissions ?? 0), 0n)
  return bits & P.Administrator ? ALL : bits
}

/** The same order as Discord: everyone, then all the roles together, then the member. */
export function channelPermissions(base, channel, { memberRoles, guildId, memberId }) {
  if (base === ALL) return ALL
  const rules = channel.permission_overwrites ?? []
  const apply = (bits, list) => {
    const join = (key) => list.reduce((sum, rule) => sum | BigInt(rule[key]), 0n)
    return (bits & ~join('deny')) | join('allow')
  }
  let bits = apply(base, rules.filter(({ id }) => id === guildId))
  bits = apply(bits, rules.filter(({ id }) => memberRoles.includes(id)))
  bits = apply(bits, rules.filter(({ id }) => id === memberId))
  return bits & P.ViewChannel ? bits : 0n
}

/** Everything that would make some part of the bot fail. */
export async function inspect(guildId, { rest, directory, botId, isAutopilot = false }) {
  directory.forget(guildId)
  const [{ roles, channels }, member] = await Promise.all([directory.read(guildId), rest.get(Routes.guildMember(guildId, botId))])
  const memberRoles = member.roles ?? []
  const base = serverPermissions(roles, memberRoles, guildId)
  const top = Math.max(0, ...roles.filter(({ id }) => memberRoles.includes(id)).map(({ position }) => position ?? 0))

  const allowedIn = (channel) => channelPermissions(base, channel, { memberRoles, guildId, memberId: botId })

  const blocked = []
  const absent = []
  for (const [name, needs] of Object.entries(NEEDS)) {
    const channel = findByName(channels, name)
    if (!channel) {
      if (!OPTIONAL.has(name)) absent.push(name)
      continue
    }
    const has = allowedIn(channel)
    const missing = needs & ~has
    if (missing) blocked.push({ name, channel, missing, canFix: (missing & ~base) === 0n && (has & P.ManageRoles) !== 0n })
  }

  const found = GIVEN_ROLES.map((name) => [name, findByName(roles, name)])
  const tags = Object.entries(TAGS).flatMap(([name, wanted]) => {
    const forum = findByName(channels, name)
    const known = forum?.available_tags ?? []
    const missing = wanted.filter(([pattern]) => (typeof pattern === 'string' ? !findByName(known, pattern) : !known.some((tag) => pattern.test(tag.name)))).map(([, tag]) => tag)
    return forum && missing.length ? [{ name, forum, missing }] : []
  })
  const loud = findByName(channels, 'announcements')
  const canCall = Boolean(loud) && (allowedIn(loud) & P.MentionEveryone) !== 0n
  return {
    base, blocked, absent, tags,
    server: (P.ManageRoles | (isAutopilot ? P.ManageChannels | P.ManageGuild : 0n)) & ~base,
    lostRoles: found.filter(([, role]) => !role).map(([name]) => name),
    highRoles: found.filter(([, role]) => role && (role.position ?? 0) >= top).map(([name]) => name),
    silentRoles: canCall ? [] : Object.values(PINGS).filter((name) => name && findByName(roles, name)?.mentionable === false)
  }
}

export const isHealthy = ({ server, blocked, absent, tags, lostRoles, highRoles, silentRoles }) =>
  !server && ![blocked, absent, tags, lostRoles, highRoles, silentRoles].some((list) => list.length)

const canRepair = ({ base, blocked, tags, lostRoles }) =>
  blocked.some(({ canFix }) => canFix) || (lostRoles.length > 0 && (base & P.ManageRoles) !== 0n) || (tags.length > 0 && (base & P.ManageChannels) !== 0n)

/**
 * Only touches what is its own: a rule for the bot in the channels where it works, a role that people choose, and a tag
 * of a forum. It never changes what somebody else may do.
 */
export async function repair(guildId, found, { rest, directory, botId, warn }) {
  const attempt = (what, task) => task().then(() => true, (error) => {
    warn(`Could not repair ${what}: ${error.message}`)
    return false
  })
  for (const { name, channel, missing, canFix } of found.blocked) {
    if (!canFix) continue
    const old = channel.permission_overwrites?.find(({ id }) => id === botId)
    await attempt(`#${name}`, () => rest.put(Routes.channelPermission(channel.id, botId), {
      body: { type: OverwriteType.Member, allow: String(BigInt(old?.allow ?? 0) | missing), deny: String(BigInt(old?.deny ?? 0) & ~missing) }
    }))
  }
  if (found.base & P.ManageRoles) {
    for (const name of found.lostRoles) await attempt(`the role ${name}`, () => rest.post(Routes.guildRoles(guildId), { body: { name, permissions: '0', mentionable: false } }))
  }
  if (found.base & P.ManageChannels) {
    for (const { name, forum, missing } of found.tags) {
      const known = forum.available_tags ?? []
      if (known.length + missing.length > MAX_TAGS) continue
      await attempt(`the tags of #${name}`, () => rest.patch(Routes.channel(forum.id), { body: { available_tags: [...known, ...missing.map((tag) => ({ name: tag, moderated: false }))] } }))
    }
  }
  directory.forget(guildId)
}

export function buildReport(locale, found) {
  if (isHealthy(found)) {
    return {
      title: say(locale, { en: 'The archives are in order', pt: 'Os arquivos estão em ordem' }),
      description: say(locale, { en: 'I can work in every channel, and nothing is missing.', pt: 'Consigo trabalhar em todos os canais, e não falta nada.' }),
      color: COLORS.SUCCESS_PATINA
    }
  }
  const list = (items) => items.map((name) => `**${name}**`).join(', ')
  const lines = [
    ...(found.server ? [say(locale, { en: `In the whole server, my role needs: ${namesOf(found.server, locale)}.`, pt: `No servidor todo, o meu cargo precisa de: ${namesOf(found.server, locale)}.` })] : []),
    ...found.blocked.map(({ channel, missing }) => `<#${channel.id}>: ${say(locale, { en: 'I need', pt: 'preciso de' })} ${namesOf(missing, locale)}.`),
    ...(found.absent.length ? [say(locale, { en: `Channels I do not find: ${list(found.absent)}.`, pt: `Canais que não encontro: ${list(found.absent)}.` })] : []),
    ...(found.lostRoles.length ? [say(locale, { en: `Roles that do not exist: ${list(found.lostRoles)}.`, pt: `Cargos que não existem: ${list(found.lostRoles)}.` })] : []),
    ...(found.highRoles.length ? [say(locale, { en: `Roles above mine, which I cannot give: ${list(found.highRoles)}. Drag my role above them.`, pt: `Cargos acima do meu, que não consigo entregar: ${list(found.highRoles)}. Arraste o meu cargo para cima deles.` })] : []),
    ...found.tags.map(({ forum, missing }) => `<#${forum.id}>: ${say(locale, { en: 'missing tags', pt: 'faltam as tags' })} ${list(missing)}.`),
    ...(found.silentRoles.length
      ? [say(locale, {
          en: `Notices for ${list(found.silentRoles)} call nobody. Give me **Mention @everyone, @here and All Roles** in #announcements: I only ever call the role of the notice.`,
          pt: `Avisos para ${list(found.silentRoles)} não chamam ninguém. Me dê **Mencionar @everyone, @here e todos os cargos** em #announcements: eu só chamo o cargo do aviso.`
        })]
      : [])
  ]
  return {
    title: say(locale, { en: 'Something is out of place in the archives', pt: 'Algo está fora do lugar nos arquivos' }),
    description: clip(lines.map((text) => `- ${text}`).join('\n'), LIMITS.description / 2),
    color: COLORS.SANITY_BROKEN
  }
}

const repairButton = (locale) => row(button(say(locale, { en: 'Repair what you can', pt: 'Consertar o que der' }), 'archivist_repair', 1))
const answerWith = (locale, found) => ({ embeds: [buildReport(locale, found)], components: canRepair(found) ? [repairButton(locale)] : [] })

/** Tells the team when the list of problems changes. On autopilot, it repairs first. */
export async function watchHealth(ctx) {
  const { rest, directory, state, communityGuildId: guildId, isAutopilot } = ctx
  let found = await inspect(guildId, ctx)
  const known = state.note('health', 'report')?.text
  const written = () => JSON.stringify(buildReport('en-US', found))
  // What it could not repair is not tried again until something changes
  if (isAutopilot && canRepair(found) && written() !== known) {
    await repair(guildId, found, ctx)
    found = await inspect(guildId, ctx)
  }
  const text = written()
  if (text === known) return
  if (known !== undefined || !isHealthy(found)) {
    const logs = await directory.channel(guildId, LOGS)
    if (!logs) throw new Error(buildReport('en-US', found).description)
    await send(rest, logs.id, { embeds: [buildReport('en-US', found), buildReport('pt-BR', found)] }).catch((error) => {
      throw new Error(`#${LOGS} does not take the report (${error.message}). ${buildReport('en-US', found).description}`, { cause: error })
    })
  }
  await state.write('health', 'report', { text })
}

async function showHealth(ctx) {
  if (await refuseOutsiders(ctx)) return
  await ctx.respond.defer()
  await ctx.respond.edit(answerWith(ctx.locale, await inspect(ctx.interaction.guild_id, ctx)))
}

async function pressRepair(ctx) {
  if (await refuseOutsiders(ctx)) return
  const { interaction: { guild_id: guildId }, respond, locale } = ctx
  await respond.deferUpdate()
  await repair(guildId, await inspect(guildId, ctx), ctx)
  // Whatever is still there needs a person: the button would do nothing
  await respond.edit({ embeds: [buildReport(locale, await inspect(guildId, ctx))], components: [] })
}

export const health = {
  commands: [{
    name: 'health', description: 'See what keeps the bot from working in this server, and repair it',
    description_localizations: { 'pt-BR': 'Mostra o que impede o bot de trabalhar neste servidor, e conserta' },
    default_member_permissions: STEWARD_PERMISSIONS
  }],
  onCommand: { health: showHealth },
  onComponent: { archivist_repair: pressRepair }
}
