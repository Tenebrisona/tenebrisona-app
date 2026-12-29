/** `/track` ties a post of the forums to an issue on GitHub. When the issue is fixed and released, the post hears it. */
import { ApplicationCommandOptionType, Routes } from 'discord-api-types/v10'
import { refuseOutsiders } from './announcements.mjs'
import { CARED_FORUMS } from './care.mjs'
import { closeCase } from './community.mjs'
import { createGitHub } from './github-feed.mjs'
import { findByName, STEWARD_PERMISSIONS } from './guild.mjs'
import { send } from './messages.mjs'
import { APP_REPO, clip, COLORS, LIMITS, linkButton, plainText, row, say, siteUrl, WEB_REPO } from './theme.mjs'

const REPOS = { app: APP_REPO, site: WEB_REPO }
const UNKNOWN_CHANNEL = 10003
const GITHUB_EVERY = 15 * 60_000
/** The merge that closes an issue is some seconds older than the closing. */
const CLOSING_TAKES = 60_000

const issueUrl = (repo, number) => `https://github.com/${repo}/issues/${number}`
const card = (description, color, extra = {}) => ({ embeds: [{ description, color }], ...extra })

const TRACKED = (repo, issue) => ({
  embeds: [{
    title: clip(`#${issue.number} ${plainText(issue.title)}`, LIMITS.title),
    url: issueUrl(repo, issue.number),
    description: 'This post now follows this issue. I tell you here when it changes.\nEsta postagem agora acompanha esta issue. Eu aviso aqui quando ela mudar.',
    color: COLORS.BRASS
  }]
})
const FIXED = card('Fixed in the code. I come back when the version with it is out.\nCorrigido no código. Eu volto quando sair a versão com a correção.', COLORS.SUCCESS_PATINA)
const SHIPPED_SITE = card('Fixed on the site.\nCorrigido no site.', COLORS.SUCCESS_PATINA)
const DECLINED = (repo, number) => card('The issue was closed without a change. The reason is there.\nA issue foi fechada sem mudança. O motivo está lá.', COLORS.LINE_CONTROL, { components: [row(linkButton(`#${number}`, issueUrl(repo, number)))] })
const RELEASED = (tag, ownerId) => card(
  `It is out in **Tenebrisona ${tag}**. The app offers the update on the home screen.\nSaiu no **Tenebrisona ${tag}**. O app oferece a atualização na tela inicial.`, COLORS.LAMP,
  { ...(ownerId && { content: `<@${ownerId}>`, allowed_mentions: { users: [ownerId] } }), components: [row(linkButton('Download · Baixar', siteUrl('/download/')))] }
)

export async function followIssues({ rest, directory, state, communityGuildId: guildId, fetch, githubToken, now }) {
  const tracked = (phase) => state.notes('tracked').filter(([, note]) => note.phase === phase)
  /** A post that was deleted is forgotten. */
  const tell = async (threadId, data) => {
    try {
      await send(rest, threadId, data)
      return true
    } catch (error) {
      if (error.code !== UNKNOWN_CHANNEL) throw error
      await state.erase('tracked', threadId)
      return false
    }
  }
  const close = async (threadId) => {
    await state.erase('tracked', threadId)
    const thread = await rest.get(Routes.channel(threadId))
    const { channels } = await directory.read(guildId)
    await closeCase(rest, thread, channels.find(({ id }) => id === thread.parent_id))
  }

  const isTime = now() - (state.note('asked', 'issues')?.at ?? 0) >= GITHUB_EVERY
  if (isTime && tracked('open').length) await state.write('asked', 'issues', { at: now() })
  const read = createGitHub({ fetch, state, token: githubToken, now })
  for (const repo of isTime ? new Set(tracked('open').map(([, note]) => note.repo)) : []) {
    const path = `/repos/${repo}/issues?state=closed&sort=updated&direction=desc&per_page=50`
    const answer = await read(path)
    if (!answer) continue
    for (const [threadId, note] of tracked('open').filter(([, item]) => item.repo === repo)) {
      const issue = answer.data.find(({ number }) => number === note.number)
      if (!issue) continue
      if (issue.state_reason === 'not_planned' || issue.state_reason === 'duplicate') {
        if (await tell(threadId, DECLINED(repo, note.number))) await state.erase('tracked', threadId)
      } else if (repo === APP_REPO) {
        if (await tell(threadId, FIXED)) await state.write('tracked', threadId, { ...note, phase: 'fixed', closedAt: issue.closed_at })
      } else if (await tell(threadId, SHIPPED_SITE)) await close(threadId)
    }
    await state.setEtag(path, answer.etag)
  }

  const latest = state.note('latest', APP_REPO)
  for (const [threadId, note] of tracked('fixed')) {
    if (!latest || Date.parse(latest.codeAt) + CLOSING_TAKES < Date.parse(note.closedAt)) continue
    const { owner_id: ownerId } = await rest.get(Routes.channel(threadId)).catch(() => ({}))
    if (await tell(threadId, RELEASED(latest.tag, ownerId))) await close(threadId)
  }
}

async function track(ctx) {
  const { interaction, options, rest, directory, state, respond, locale, fetch, githubToken } = ctx
  if (await refuseOutsiders(ctx)) return
  const { channels } = await directory.read(interaction.guild_id)
  const thread = await rest.get(Routes.channel(interaction.channel_id))
  const isCared = CARED_FORUMS.some((name) => findByName(channels, name)?.id === thread.parent_id)
  if (!isCared) return respond.whisper(say(locale, { en: 'Use it inside a post of **#help-and-support** or **#bug-reports**.', pt: 'Use dentro de uma postagem de **#help-and-support** ou **#bug-reports**.' }))
  const repo = REPOS[options.repo ?? 'app']
  const response = await fetch(`https://api.github.com/repos/${repo}/issues/${options.issue}`, {
    headers: { accept: 'application/vnd.github+json', 'user-agent': 'tenebrisona-archivist', ...(githubToken && { authorization: `Bearer ${githubToken}` }) },
    signal: AbortSignal.timeout(2000)
  })
  const issue = response.ok ? await response.json() : null
  if (!issue || issue.pull_request) return respond.whisper(say(locale, { en: `I did not find the issue #${options.issue} there.`, pt: `Não encontrei a issue #${options.issue} lá.` }))
  if (issue.state === 'closed') return respond.whisper(say(locale, { en: 'That issue is already closed.', pt: 'Essa issue já está fechada.' }))
  await state.write('tracked', thread.id, { repo, number: issue.number, phase: 'open' })
  await respond.reply(TRACKED(repo, issue))
}

export const bridge = {
  commands: [{
    name: 'track', description: 'Tie this post to an issue on GitHub, and tell its author when the fix is out',
    description_localizations: { 'pt-BR': 'Liga esta postagem a uma issue do GitHub, e avisa a autoria quando a correção sair' },
    default_member_permissions: STEWARD_PERMISSIONS,
    options: [
      { type: ApplicationCommandOptionType.Integer, name: 'issue', description: 'Number of the issue', description_localizations: { 'pt-BR': 'Número da issue' }, required: true, min_value: 1 },
      {
        type: ApplicationCommandOptionType.String, name: 'repo', description: 'Where it is (the app by default)', description_localizations: { 'pt-BR': 'Onde ela está (o app, se ficar vazio)' },
        choices: [{ name: 'App', value: 'app' }, { name: 'Site', value: 'site' }]
      }
    ]
  }],
  onCommand: { track }
}
