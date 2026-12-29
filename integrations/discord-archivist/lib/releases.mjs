/** The messages of a new version: the chronicle in #changelog and the invitation in #announcements. */
import { Routes } from 'discord-api-types/v10'
import { changelogSection } from '../../../scripts/devops/release-plan.mjs'
import { canCrosspost, crosspost, isCrossposted, mention, messageUrl, send } from './messages.mjs'
import { APP_URL, clip, COLORS, linkButton, row, siteUrl } from './theme.mjs'

export const RELEASE_ROLE = '🔔 Releases'
/** Of the 4096 of an embed. */
const CHUNK = 3800
const TAG = /^v(\d+\.\d+\.\d+(?:-[0-9A-Za-z.-]+)?)$/

export function versionOf(tag) {
  const version = TAG.exec(tag ?? '')?.[1]
  if (!version) throw new Error(`"${tag ?? ''}" is not a tag of a release, such as v0.2.0`)
  return version
}

export const releaseLinks = (tag) => ({
  download: siteUrl('/download/'),
  release: `${APP_URL}/releases/tag/${tag}`,
  checksums: `${APP_URL}/releases/download/${tag}/SHA256SUMS.txt`
})

/** A link to a file of the repository only works in GitHub. */
const withFullLinks = (markdown, tag) => markdown.replace(/\]\((?![a-z]+:|#)([^)\s]+)\)/gi, (_match, path) => `](${APP_URL}/blob/${tag}/${path.replace(/^\.\//, '')})`)

/** Cuts between sections when it can, then between lines, and inside a line only when it has no other way. */
export function splitMarkdown(markdown, max = CHUNK) {
  const pieces = markdown.trim().split(/\n(?=### )/).flatMap((section) => (section.length <= max ? [section] : section.split('\n')))
    .flatMap((line) => line.match(new RegExp(`[\\s\\S]{1,${max}}`, 'g')) ?? [''])
  const chunks = []
  for (const piece of pieces) {
    const last = chunks.at(-1)
    if (last !== undefined && last.length + piece.length + 1 <= max) chunks[chunks.length - 1] = `${last}\n${piece}`
    else chunks.push(piece)
  }
  return chunks.map((chunk) => chunk.trim()).filter(Boolean)
}

/** The first item of each section, up to its first sentence. */
export function highlights(markdown, max = 4) {
  return markdown.split(/^### .*$/m)
    .map((section) => /^[-*] (.+)$/m.exec(section)?.[1])
    .filter(Boolean)
    .slice(0, max)
    .map((item) => clip(/^.*?[.!?](?=\s|$)/.exec(item)?.[0] ?? item, 220))
}

function buttons(tag) {
  const links = releaseLinks(tag)
  return [row(
    linkButton('Download · Baixar', links.download),
    linkButton('GitHub Release', links.release),
    linkButton('SHA256SUMS.txt', links.checksums)
  )]
}

/** Each message has its own footer, which tells a second run that it is already there. */
export function buildChronicle(tag, { english, portuguese }) {
  const url = releaseLinks(tag).release
  const messages = [
    { text: english, language: 'EN', title: `Tenebrisona ${tag} · Chronicle of changes`, color: COLORS.LAMP },
    { text: portuguese, language: 'PT-BR', title: `Tenebrisona ${tag} · Crônica das mudanças`, color: COLORS.BRASS }
  ].flatMap(({ text, language, title, color }) => {
    const chunks = splitMarkdown(withFullLinks(text, tag))
    return chunks.map((description, i) => ({
      embeds: [{ ...(i === 0 && { title, url }), description, color, footer: { text: `Tenebrisona ${tag} · ${language} · ${i + 1}/${chunks.length}` } }]
    }))
  })
  messages.at(-1).components = buttons(tag)
  return messages
}

export function buildInvitation(tag, { english, portuguese }, role) {
  const list = (text) => highlights(withFullLinks(text, tag)).map((item) => `- ${item}`).join('\n')
  return {
    ...mention(role),
    embeds: [
      {
        title: `Tenebrisona ${tag} is on the table`,
        url: releaseLinks(tag).download,
        description: `A new volume left the archives. Light the lamp and see what changed:\n\n${list(english)}\n\nFree, open source, and it keeps everything on your computer. The whole chronicle is in **#changelog**.`,
        color: COLORS.LAMP
      },
      {
        title: `O Tenebrisona ${tag} está na mesa`,
        url: siteUrl('/download/', true),
        description: `Um novo volume saiu dos arquivos. Acenda o lampião e veja o que mudou:\n\n${list(portuguese)}\n\nGrátis, de código aberto, e tudo fica no seu computador. A crônica completa está em **#changelog**.`,
        color: COLORS.BRASS,
        footer: { text: `Tenebrisona ${tag} · Release` }
      }
    ],
    components: buttons(tag)
  }
}

export function buildRelease(tag, changelogs, role) {
  const version = versionOf(tag)
  const notes = { english: changelogSection(changelogs.english, version), portuguese: changelogSection(changelogs.portuguese, version) }
  return { chronicle: buildChronicle(tag, notes), invitation: buildInvitation(tag, notes, role) }
}

const markOf = (message) => message.embeds?.at(-1)?.footer?.text

/** Posts what is missing, so that a run that stopped halfway can be repeated. */
export async function announceRelease({ rest, directory, guildId, tag, changelogs, log = console.log }) {
  const channels = {}
  for (const name of ['changelog', 'announcements']) {
    channels[name] = await directory.channel(guildId, name)
    if (!channels[name]) throw new Error(`The server has no #${name}`)
  }
  const role = await directory.role(guildId, RELEASE_ROLE)
  if (!role) log(`::warning::The server has no role "${RELEASE_ROLE}": nobody will be mentioned`)
  const { chronicle, invitation } = buildRelease(tag, changelogs, role)
  const { id: botId } = await rest.get(Routes.user())

  const posted = []
  for (const [name, messages] of [['changelog', chronicle], ['announcements', [invitation]]]) {
    const channel = channels[name]
    const recent = await rest.get(Routes.channelMessages(channel.id), { query: new URLSearchParams({ limit: '100' }) })
    for (const message of messages) {
      const mark = markOf(message)
      const old = recent.find((item) => item.author?.id === botId && markOf(item) === mark)
      const sent = old ?? await send(rest, channel.id, message)
      // The message is already there: a refusal here must not keep the next ones from going out
      if (canCrosspost(channel) && !isCrossposted(sent)) await crosspost(rest, channel.id, sent.id).catch((error) => log(`::warning::#${name}: not sent to the servers that follow it (${error.message})`))
      log(`#${name}: ${old ? 'already there' : 'posted'}, ${mark}`)
      posted.push(messageUrl(guildId, channel.id, sent.id))
    }
    if (!canCrosspost(channel)) log(`::warning::#${name} is not an announcement channel: the servers that follow it get nothing`)
  }
  return posted
}
