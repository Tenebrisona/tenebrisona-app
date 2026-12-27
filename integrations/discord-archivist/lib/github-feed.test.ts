import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { fakeDiscord, GUILD } from './fake-discord'
import { createFeed } from './github-feed.mjs'
import { openState } from './state.mjs'

const APP = 'https://api.github.com/repos/Tenebrisona/tenebrisona-app'
const WEB = 'https://api.github.com/repos/Tenebrisona/tenebrisona-web'
const START = Date.parse('2027-01-10T12:00:00Z')
const release = (id: number, day: string) => ({ id, tag_name: `v0.${id}.0`, html_url: `https://github.com/r/${id}`, draft: false, published_at: `2027-01-${day}T00:00:00Z` })
const pull = (id: number, day: string | null, title = `Pull ${id}`) => ({ id, number: id, title, html_url: `https://github.com/p/${id}`, merged_at: day && `2027-01-${day}T00:00:00Z`, user: { login: 'someone' } })
const issue = (id: number, ...labels: string[]) => ({ id, number: id, title: `Issue ${id}`, html_url: `https://github.com/i/${id}`, labels: labels.map((name) => ({ name })) })
const pack = (change = {}) => ({ kind: 'voice', order: 1, author: 'Tenebrisona', license: 'CC0-1.0', name: { en: 'Priest', 'pt-br': 'Sacerdote' }, summary: { en: 'Water.', 'pt-br': 'Água.' }, ...change })

/** A GitHub and a site that a test can change. Each list has an ETag that follows what it has. */
function fakeWeb() {
  const lists: Record<string, unknown[]> = {
    [`${APP}/releases`]: [release(1, '01')], [`${APP}/pulls`]: [pull(1, '02'), pull(2, null)], [`${APP}/issues`]: [issue(1, 'good first issue'), issue(2, 'bug')],
    [`${WEB}/releases`]: [], [`${WEB}/pulls`]: [], [`${WEB}/issues`]: [], [`${WEB}/contents/src/content/packs`]: [{ name: 'old.json' }, { name: 'soon.json' }]
  }
  const packs: Record<string, unknown> = { 'old.json': pack(), 'soon.json': pack({ status: 'preparing' }) }
  const requests: { url: string; status: number }[] = []
  let refusal: Response | undefined
  const online = new Set<string>()
  const fetch = async (input: string, { headers = {} }: { headers?: Record<string, string> } = {}) => {
    const url = new URL(input)
    const answer = () => {
      if (url.hostname === 'raw.githubusercontent.com') return Response.json(packs[url.pathname.split('/').at(-1)!])
      if (url.hostname === 'tenebrisona.com') return new Response(null, { status: online.has(url.pathname) ? 200 : 404 })
      if (refusal) return refusal.clone()
      const list = lists[url.origin + url.pathname]
      const etag = `"${JSON.stringify(list).length}-${JSON.stringify(list)}"`
      return headers['if-none-match'] === etag ? new Response(null, { status: 304 }) : Response.json(list, { headers: { etag } })
    }
    const response = answer()
    requests.push({ url: input, status: response.status })
    return response
  }
  return { lists, packs, requests, online, fetch, refuse: (response?: Response) => void (refusal = response) }
}

async function setUp(answers = {}) {
  const web = fakeWeb()
  const discord = await fakeDiscord(answers)
  let time = START
  const feed = createFeed({ ...discord, guildId: GUILD, fetch: web.fetch as typeof fetch, now: () => time })
  await feed.poll()
  return { web, discord, feed, later: (minutes: number) => void (time += minutes * 60_000) }
}

it('says nothing about what was there before it, and then asks only for changes', async () => {
  const { web, discord, feed } = await setUp()
  expect(discord.calls.filter(({ method }) => method === 'post')).toEqual([])
  web.requests.length = 0
  await feed.poll()
  expect(web.requests).toHaveLength(7)
  expect(web.requests.every(({ status }) => status === 304)).toBe(true)
})

it('tells each release, and the merges of a round in one card, only once', async () => {
  const { web, discord, feed } = await setUp()
  web.lists[`${APP}/releases`] = [release(3, '12'), release(2, '11'), release(1, '01')]
  web.lists[`${APP}/pulls`] = [pull(4, '13'), pull(3, '12', '[x](http://evil) @everyone'), pull(5, null), pull(9, '03'), pull(1, '02')]
  await feed.poll()
  await feed.poll()
  const cards = discord.sentTo('github-feed')
  expect(cards.map(({ embeds }) => embeds[0].title)).toEqual(['tenebrisona-app v0.2.0', 'tenebrisona-app v0.3.0', 'tenebrisona-app · Merged into main · Entrou na main'])
  const { description } = cards[2].embeds[0]
  expect(description.split('\n').map((line: string) => /\[#(\d+)/.exec(line)?.[1])).toEqual(['3', '4'])
  expect(description).toContain('\\[x\\]\\(http://evil\\)')
  expect(description).not.toContain('@everyone')
  expect(cards[2].allowed_mentions).toEqual({ parse: [] })
})

it('calls for help with the issues that welcome it, also when the label comes later', async () => {
  const { web, discord, feed } = await setUp()
  web.lists[`${APP}/issues`] = [issue(2, 'bug', 'help wanted'), issue(3, 'good first issue'), { ...issue(4, 'help wanted'), pull_request: {} }, issue(1, 'good first issue')]
  await feed.poll()
  await feed.poll()
  const [card] = discord.sentTo('github-feed')
  expect(card.embeds[0].description).toMatch(/#2.*help wanted[\s\S]*#3.*good first issue/)
  expect(card.embeds[0].description).not.toContain('#1')
  expect(card.embeds[0].description).not.toContain('#4')
  const [invitation] = discord.sentTo('open-source-dev')
  expect(invitation.embeds[0].description).toContain('#3')
  expect(invitation.embeds[0].description).not.toContain('#2')
  expect(discord.sentTo('github-feed')).toHaveLength(1)
})

it('shows a new pack in the forum when it is ready and the site has it', async () => {
  const { web, discord, feed } = await setUp()
  const posts = () => discord.calls.filter(({ route }) => route === '/channels/c-packs-and-voices/threads').map(({ body }) => body)
  web.lists[`${WEB}/contents/src/content/packs`].push({ name: 'priest.json' }, { name: '../x.json' })
  web.packs['priest.json'] = pack()
  await feed.poll()
  expect(posts()).toEqual([])
  web.online.add('/voices/en/priest.json')
  await feed.poll()
  await feed.poll()
  expect(posts()).toHaveLength(1)
  expect(posts()[0]).toMatchObject({ name: 'Priest', applied_tags: ['t-voice', 't-cc0'], message: { content: '<@&r-🔔 Packs & Voices>', allowed_mentions: { roles: ['r-🔔 Packs & Voices'] } } })
  expect(posts()[0].message.components[0].components[0].url).toBe('https://tenebrisona.com/voices/en/priest.json')
})

it('tries again when Discord refuses, without losing nor repeating anything', async () => {
  let isDown = true
  const { web, discord, feed } = await setUp({
    'post /channels/c-github-feed/messages': () => {
      if (isDown) throw new Error('down')
      return { id: 'ok' }
    }
  })
  web.lists[`${APP}/releases`].unshift(release(2, '11'))
  await feed.poll()
  isDown = false
  await feed.poll()
  await feed.poll()
  expect(discord.sentTo('github-feed')).toHaveLength(2)
})

it('waits for as long as GitHub asks', async () => {
  const { web, feed, later } = await setUp()
  web.requests.length = 0
  web.refuse(new Response(null, { status: 403, headers: { 'x-ratelimit-remaining': '0', 'x-ratelimit-reset': String(START / 1000 + 1800) } }))
  await feed.poll()
  expect(web.requests).toHaveLength(1)
  web.refuse()
  later(29)
  await feed.poll()
  expect(web.requests).toHaveLength(1)
  later(2)
  await feed.poll()
  expect(web.requests).toHaveLength(8)
})

it('goes on with the other lists when one fails', async () => {
  const { web, discord, feed } = await setUp()
  web.refuse(new Response(null, { status: 500 }))
  web.requests.length = 0
  await feed.poll()
  expect(web.requests).toHaveLength(7)
  expect(discord.sentTo('github-feed')).toEqual([])
})

let folder: string
beforeEach(async () => {
  folder = await mkdtemp(join(tmpdir(), 'archivist-'))
})
afterEach(() => rm(folder, { recursive: true, force: true }))

it('remembers after a restart', async () => {
  const path = join(folder, 'new', 'state.json')
  const state = await openState(path)
  await Promise.all([state.add('sealed', 1, 2), state.add('sealed', 2, 3), state.begin('packs', 'today'), state.setEtag('/x', '"1"')])
  const again = await openState(path)
  expect([1, 2, 3, 4].map((id) => again.has('sealed', id))).toEqual([true, true, true, false])
  expect([again.since('packs'), again.etag('/x')]).toEqual(['today', '"1"'])
})

it('starts from now when the file is damaged, and keeps the old one', async () => {
  const path = join(folder, 'state.json')
  const warn = vi.fn()
  await writeFile(path, '{broken')
  const state = await openState(path, warn)
  expect(state.since('packs')).toBeUndefined()
  expect(warn).toHaveBeenCalledOnce()
  expect(await readFile(`${path}.broken`, 'utf8')).toBe('{broken')
  await writeFile(path, '{"seen":{"sealed":"x"},"etags":[1],"since":null}')
  expect((await openState(path)).has('sealed', 'x')).toBe(false)
})
