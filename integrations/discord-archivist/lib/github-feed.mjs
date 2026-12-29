/**
 * Looks at the two public repositories from time to time, and tells the server what is new. It opens no port and needs
 * no webhook. Each address is asked with its ETag, and what was already told is in the state file.
 */
import { findByName } from './guild.mjs'
import { mention, send } from './messages.mjs'
import { createQuietWarn } from './rounds.mjs'
import { APP_REPO, clip, COLORS, LIMITS, linkButton, plainText, row, safeUrl, SITE_URL, siteUrl, WEB_REPO } from './theme.mjs'

const API = 'https://api.github.com'
const FEED = 'github-feed'
const WORKSHOP = 'open-source-dev'
const SHOWCASE = 'packs-and-voices'
const PACKS_ROLE = '🔔 Packs & Voices'
const WELCOMING = ['good first issue', 'help wanted']
/** Without a token, GitHub answers 60 times an hour, and each round asks 7. */
export const MIN_POLL_MINUTES = 10
export const DEFAULT_POLL_MINUTES = 15

const shortName = (repo) => repo.split('/')[1]
const labelsOf = (issue) => issue.labels.map((label) => (typeof label === 'string' ? label : label.name).toLowerCase())
const isWelcoming = (issue) => !issue.pull_request && labelsOf(issue).some((name) => WELCOMING.includes(name))

export class RateLimited extends Error {
  constructor(until) {
    super(`GitHub asked to wait until ${new Date(until).toISOString()}`)
    this.until = until
  }
}

export function createGitHub({ fetch = globalThis.fetch, state, token, now = Date.now }) {
  /** The answer and its ETag, or null when nothing changed. */
  return async function read(path, { isWhole = false } = {}) {
    const etag = isWhole ? undefined : state.etag(path)
    const response = await fetch(`${API}${path}`, {
      headers: {
        accept: 'application/vnd.github+json', 'user-agent': 'tenebrisona-archivist', 'x-github-api-version': '2022-11-28',
        ...(etag && { 'if-none-match': etag }), ...(token && { authorization: `Bearer ${token}` })
      },
      signal: AbortSignal.timeout(15_000)
    })
    if (response.status === 304) return null
    if (response.status === 429 || (response.status === 403 && (response.headers.get('retry-after') || response.headers.get('x-ratelimit-remaining') === '0'))) {
      const seconds = Number(response.headers.get('retry-after'))
      const reset = Number(response.headers.get('x-ratelimit-reset')) * 1000
      throw new RateLimited(seconds > 0 ? now() + seconds * 1000 : Math.max(reset || 0, now() + 60_000))
    }
    if (!response.ok) throw new Error(`GitHub answered ${response.status} for ${path}`)
    return { data: await response.json(), etag: response.headers.get('etag') }
  }
}

export const buildReleaseCard = (repo, release) => ({
  embeds: [{
    title: clip(`${shortName(repo)} ${plainText(release.tag_name)}`, LIMITS.title),
    url: release.html_url,
    description: 'A new version is out. The chronicle is in **#changelog**.\nSaiu uma versão nova. A crônica está em **#changelog**.',
    color: COLORS.LAMP
  }]
})

const line = ({ number, title, html_url: url }, extra = '') => `- [#${number}](${url}) ${clip(plainText(title), 140)}${extra}`
/** 15 lines of this size fit in one embed. */
const MAX_LINES = 15
function lines(items, toLine) {
  const shown = items.slice(0, MAX_LINES).map(toLine)
  return items.length > MAX_LINES ? [...shown, `- … +${items.length - MAX_LINES}`].join('\n') : shown.join('\n')
}

export const buildMergesCard = (repo, pulls) => ({
  embeds: [{
    title: `${shortName(repo)} · Merged into main · Entrou na main`,
    url: `https://github.com/${repo}/pulls?q=is%3Apr+is%3Amerged`,
    description: lines(pulls, (pull) => line(pull, pull.user ? ` · ${plainText(pull.user.login)}` : '')),
    color: COLORS.BRASS
  }]
})

export const buildIssuesCard = (repo, issues) => ({
  embeds: [{
    title: `${shortName(repo)} · Hands wanted · Precisa-se de mãos`,
    url: `https://github.com/${repo}/issues`,
    description: lines(issues, (issue) => line(issue, ` · ${labelsOf(issue).filter((name) => WELCOMING.includes(name)).map((name) => `\`${name}\``).join(' ')}`)),
    color: COLORS.SUCCESS_PATINA
  }]
})

export function buildPackPost(id, pack, forum, role) {
  const isVoice = pack.kind === 'voice'
  const wanted = [isVoice ? 'Voice Preset' : 'Sound Pack', pack.license === 'CC0-1.0' ? 'CC0' : 'CC BY 4.0']
  const tags = wanted.map((name) => findByName(forum.available_tags ?? [], name)?.id).filter(Boolean)
  const url = safeUrl(pack.url)
  const links = isVoice
    ? [linkButton('Voice (EN)', `${SITE_URL}/voices/en/${id}.json`), linkButton('Voz (PT-BR)', `${SITE_URL}/voices/pt-br/${id}.json`)]
    : url ? [linkButton('Download · Baixar', url)] : []
  return {
    name: clip(pack.name.en, LIMITS.threadName),
    ...(tags.length && { applied_tags: tags }),
    message: {
      allowed_mentions: { parse: [] },
      ...mention(role),
      embeds: [
        { title: clip(plainText(pack.name.en), LIMITS.title), url: siteUrl('/packs/'), description: clip(plainText(pack.summary.en), 1500), color: COLORS.LAMP },
        {
          title: clip(plainText(pack.name['pt-br']), LIMITS.title), url: siteUrl('/packs/', true), description: clip(plainText(pack.summary['pt-br']), 1500), color: COLORS.BRASS,
          footer: { text: clip(`${pack.author} · ${pack.license}`, LIMITS.footer) }
        }
      ],
      components: [row(...links, linkButton('tenebrisona.com', siteUrl('/packs/')))]
    }
  }
}

export function createFeed({ rest, directory, guildId, state, fetch = globalThis.fetch, token, now = Date.now, warn = console.warn }) {
  const read = createGitHub({ fetch, state, token, now })
  let pausedUntil = 0
  let isStopped = false
  const voice = createQuietWarn(warn)
  const remember = (kind, id, item) => state.write('week', `${kind}:${id}`, { kind, ...item })

  async function post(name, data) {
    const channel = await directory.channel(guildId, name)
    if (!channel) throw new Error(`The server has no #${name}`)
    return send(rest, channel.id, data)
  }

  /**
   * One list of GitHub. The first time, everything in it is old. After that, `tell` gets what is new, and only what it
   * told is remembered: when Discord fails, the ETag stays as it was, and the next round tries again.
   */
  async function follow({ key, path, idOf, isNews = () => true, sees, tell }) {
    // An older version of the bot read this list and did not keep what `sees` keeps
    const answer = await read(path, { isWhole: Boolean(sees) && !state.note('looked', key) })
    if (!answer) return
    if (sees) {
      await sees(answer.data)
      await state.write('looked', key, {})
    }
    const items = answer.data.filter((item) => isNews(item, state.since(key)))
    if (!state.since(key)) {
      await state.add(key, ...items.map(idOf))
      await state.begin(key, new Date(now()).toISOString())
    } else {
      const fresh = items.filter((item) => !state.has(key, idOf(item)))
      if (fresh.length) await tell(fresh, (...told) => state.add(key, ...told.map(idOf)))
    }
    await state.setEtag(path, answer.etag)
  }

  const after = (date, since) => Boolean(date) && (!since || date >= since)
  const idOf = ({ id }) => id

  const sourcesOf = (repo) => [
    {
      key: `releases:${repo}`, path: `/repos/${repo}/releases?per_page=10`, idOf,
      isNews: (release, since) => !release.draft && after(release.published_at, since),
      /** Other parts of the bot wait for a new version: the board, the announcement and the posts that follow an issue. */
      async sees(releases) {
        const latest = releases.find(({ draft, prerelease }) => !draft && !prerelease)
        if (!latest || state.note('latest', repo)?.tag === latest.tag_name) return
        // GitHub calls "created" the date of the commit: what was closed after it is not in the version
        await state.write('latest', repo, { tag: latest.tag_name, at: latest.published_at, codeAt: latest.created_at ?? latest.published_at })
      },
      async tell(releases, told) {
        for (const release of releases.toReversed()) {
          await post(FEED, buildReleaseCard(repo, release))
          await told(release)
          await remember('release', release.id, { title: `${shortName(repo)} ${release.tag_name}`, url: release.html_url })
        }
      }
    },
    {
      key: `merges:${repo}`, path: `/repos/${repo}/pulls?state=closed&base=main&sort=updated&direction=desc&per_page=50`, idOf,
      // A comment brings an old one back to the top of the list
      isNews: (pull, since) => after(pull.merged_at, since),
      async tell(pulls, told) {
        await post(FEED, buildMergesCard(repo, pulls.toSorted((a, b) => a.merged_at.localeCompare(b.merged_at))))
        await told(...pulls)
        for (const { id } of pulls) await remember('merge', id)
      }
    },
    {
      key: `issues:${repo}`, path: `/repos/${repo}/issues?state=open&sort=updated&direction=desc&per_page=100`, idOf, isNews: isWelcoming,
      async tell(issues, told) {
        await post(FEED, buildIssuesCard(repo, issues))
        // Told already, even if the second channel fails: nobody wants the first card twice
        await told(...issues)
        const first = issues.filter((issue) => labelsOf(issue).includes('good first issue'))
        if (first.length) await post(WORKSHOP, buildIssuesCard(repo, first))
      }
    }
  ]

  async function readPack({ name }) {
    if (!/^[a-z0-9-]+\.json$/.test(name)) return null
    const response = await fetch(`https://raw.githubusercontent.com/${WEB_REPO}/main/src/content/packs/${name}`, { signal: AbortSignal.timeout(15_000) })
    if (!response.ok) throw new Error(`GitHub answered ${response.status} for the pack ${name}`)
    const pack = await response.json()
    // The site fills it in when the file does not say
    return pack.status === undefined || pack.status === 'ready' ? pack : null
  }

  /** The merge comes minutes before the site, and a card must not lead to a page that is not there yet. */
  async function isOnSite(id, { kind }) {
    if (kind !== 'voice') return true
    const response = await fetch(`${SITE_URL}/voices/en/${id}.json`, { method: 'HEAD', signal: AbortSignal.timeout(15_000) })
    return response.ok
  }

  async function followPacks() {
    const key = 'packs'
    const path = `/repos/${WEB_REPO}/contents/src/content/packs?ref=main`
    const answer = await read(path)
    if (!answer) return
    const isFirst = !state.since(key)
    let isWaiting = false
    for (const file of answer.data) {
      const id = file.name.replace(/\.json$/, '')
      if (state.has(key, id)) continue
      const pack = await readPack(file)
      if (!pack) continue
      if (!isFirst) {
        if (!(await isOnSite(id, pack))) {
          isWaiting = true
          continue
        }
        const forum = await directory.channel(guildId, SHOWCASE)
        if (!forum) throw new Error(`The server has no #${SHOWCASE}`)
        await rest.post(`/channels/${forum.id}/threads`, { body: buildPackPost(id, pack, forum, await directory.role(guildId, PACKS_ROLE)) })
      }
      await state.add(key, id)
      if (!isFirst) await remember('pack', id, { title: pack.name.en, url: siteUrl('/packs/') })
    }
    if (isFirst) await state.begin(key, new Date(now()).toISOString())
    if (!isWaiting) await state.setEtag(path, answer.etag)
  }

  /** One round. A source that fails does not stop the others. */
  async function poll() {
    if (now() < pausedUntil) return
    const rounds = [...[APP_REPO, WEB_REPO].flatMap(sourcesOf).map((source) => [source.key, () => follow(source)]), ['packs', followPacks]]
    for (const [key, round] of rounds) {
      if (isStopped) return
      try {
        await round()
        voice.fine(key)
      } catch (error) {
        voice.problem(key, error.message)
        if (error instanceof RateLimited) {
          pausedUntil = error.until
          return
        }
      }
    }
  }

  let timer
  let current
  return {
    poll,
    start(minutes = DEFAULT_POLL_MINUTES) {
      const wait = Math.max(MIN_POLL_MINUTES, minutes) * 60_000
      const next = async () => {
        current = poll()
        await current
        if (!isStopped) timer = setTimeout(next, wait)
      }
      void next()
    },
    /** Waits for the card that is on its way, so that it is remembered. */
    async stop() {
      isStopped = true
      clearTimeout(timer)
      await current
    }
  }
}
