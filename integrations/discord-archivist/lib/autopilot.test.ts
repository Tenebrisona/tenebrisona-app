import { mkdtemp, readFile, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { PermissionFlagsBits as P } from 'discord-api-types/v10'
import { describe, expect, it, vi } from 'vitest'
import { buildDigest, heraldRelease, keepBoard, nextDigest, tendPlaytests, writeDigest } from './almanac.mjs'
import { followIssues } from './bridge.mjs'
import { tendForums } from './care.mjs'
import { CHANNELS, fakeDiscord, GUILD, ROLES } from './fake-discord'
import { channelPermissions, serverPermissions } from './guild.mjs'
import { inspect, isHealthy, repair, watchHealth } from './health.mjs'
import { createRounds } from './rounds.mjs'
import { openState } from './state.mjs'
import { raiseWards } from './wards.mjs'

/* eslint-disable @typescript-eslint/no-explicit-any */
const NOW = Date.parse('2027-01-13T12:00:00Z')
const HOUR = 3_600_000
const DAY = 24 * HOUR
const APP = 'Tenebrisona/tenebrisona-app'
const idAt = (time: number, extra = 0) => String((BigInt(time - 1_420_070_400_000) << 22n) + BigInt(extra))

async function setUp(answers: Record<string, unknown> = {}, extra = {}) {
  const discord = await fakeDiscord(answers)
  const clock = { now: NOW }
  const ctx: any = { ...discord, now: () => clock.now, log: vi.fn(), warn: vi.fn(), fetch: vi.fn(), ...extra }
  return { ...discord, ctx, clock, made: (method: string) => discord.calls.filter((call) => call.method === method) }
}

describe('the rounds', () => {
  it('go on after a failure, and say the same problem only once', async () => {
    const [warn, second] = [vi.fn(), vi.fn()]
    let problem: string | undefined = 'no'
    const rounds = createRounds({ tasks: [['A', async () => { if (problem) throw new Error(problem) }], ['B', second]], warn })
    for (const next of ['no', undefined, 'no', 'other']) {
      await rounds.poll()
      problem = next
    }
    expect(second).toHaveBeenCalledTimes(4)
    expect(warn.mock.calls.flat()).toEqual(['A: no', 'A: no'])
  })
})

describe('the memory', () => {
  it('keeps the notes between two runs, and throws away what is not a note', async () => {
    const folder = await mkdtemp(join(tmpdir(), 'archivist-'))
    try {
      const path = join(folder, 'state.json')
      const first = await openState(path)
      await first.write('posts', '1', { isTold: true })
      await first.write('posts', '2', { isTold: true })
      await first.erase('posts', '2')
      expect((await openState(path)).notes('posts')).toEqual([['1', { isTold: true }]])
      expect(JSON.parse(await readFile(path, 'utf8')).version).toBe(1)
    } finally {
      await rm(folder, { recursive: true, force: true })
    }
  })
})

describe('the health', () => {
  const MOST = P.ManageRoles | P.ManageChannels | P.ManageThreads | P.ViewChannel | P.SendMessages | P.EmbedLinks | P.ReadMessageHistory |
    P.SendMessagesInThreads | P.PinMessages | P.Connect | P.CreateEvents | P.MentionEveryone | P.ManageGuild | P.CreatePublicThreads
  const TAGS = [{ id: 's', name: 'Solved' }, { id: 'a', name: 'Voice Preset' }, { id: 'b', name: 'Sound Pack' }, { id: 'c', name: 'CC0' }, { id: 'd', name: 'CC BY 4.0' }]
  /** The bot has a role with everything it asks for; #github-feed is closed to everyone but the team. */
  const server = (own = MOST, change: (channels: any[], roles: any[]) => void = () => {}) => {
    const channels: any[] = CHANNELS.map((channel) => ({ ...channel, permission_overwrites: [] as any[], available_tags: TAGS }))
    channels.find(({ name }) => name === 'server-logs').permission_overwrites = [{ id: GUILD, allow: '0', deny: String(P.ViewChannel) }, { id: 'r-own', allow: String(P.ViewChannel), deny: '0' }]
    const roles: any[] = [{ id: GUILD, name: '@everyone', permissions: String(P.ViewChannel), position: 0 }, ...ROLES.map((role) => ({ ...role, permissions: '0', position: 1, mentionable: false })), { id: 'r-own', name: 'Own', permissions: String(own), position: 9 }]
    change(channels, roles)
    return {
      'get /guilds/1/channels': () => channels, 'get /guilds/1/roles': () => roles, 'get /guilds/1/members/bot': { roles: ['r-own'] },
      'put /channels/c-github-feed/permissions/bot': ({ body }: any) => void channels.find(({ name }) => name === 'github-feed').permission_overwrites.push({ id: 'bot', ...body })
    }
  }
  const closed = (channels: any[]) => void (channels.find(({ name }) => name === 'github-feed').permission_overwrites = [{ id: GUILD, type: 0, allow: '0', deny: String(P.SendMessages) }])

  it('follows the order of Discord: everyone, the roles, the member', () => {
    const who = { memberRoles: ['r'], guildId: GUILD, memberId: 'me' }
    const base = P.ViewChannel | P.SendMessages
    const rule = (id: string, allow: bigint, deny: bigint) => ({ id, allow: String(allow), deny: String(deny) })
    const at = (...permission_overwrites: object[]) => channelPermissions(base, { permission_overwrites }, who)
    expect(at(rule(GUILD, 0n, P.SendMessages))).toBe(P.ViewChannel)
    expect(at(rule('r', P.SendMessages, 0n), rule(GUILD, 0n, P.SendMessages))).toBe(base)
    expect(at(rule('me', 0n, P.SendMessages), rule('r', P.SendMessages, 0n))).toBe(P.ViewChannel)
    expect(at(rule(GUILD, 0n, P.ViewChannel))).toBe(0n)
    const all = serverPermissions([{ id: 'r', permissions: String(P.Administrator) }], ['r'], GUILD)
    expect(channelPermissions(all, { permission_overwrites: [rule(GUILD, 0n, base)] }, who) & base).toBe(base)
  })

  it('is fine in a server where nothing is missing', async () => {
    const { ctx, calls } = await setUp(server())
    expect(isHealthy(await inspect(GUILD, ctx))).toBe(true)
    await watchHealth(ctx)
    expect(calls.filter(({ method }) => method !== 'get')).toEqual([])
  })

  it('finds the closed channel, tells the team once, and says when it is over', async () => {
    const answers = server(MOST, closed)
    const { ctx, sentTo, made } = await setUp(answers)
    await watchHealth(ctx)
    await watchHealth(ctx)
    expect(sentTo('server-logs')).toHaveLength(1)
    expect(sentTo('server-logs')[0].embeds[0].description).toBe('- <#c-github-feed>: I need Send Messages.')
    // Without the autopilot, it only tells
    expect(made('put')).toEqual([])
    await repair(GUILD, await inspect(GUILD, ctx), ctx)
    await watchHealth(ctx)
    expect(sentTo('server-logs')).toHaveLength(2)
    expect(sentTo('server-logs')[1].embeds[0].title).toContain('in order')
  })

  it('opens the channel only for itself on autopilot', async () => {
    const { ctx, made } = await setUp(server(MOST, closed), { isAutopilot: true })
    await watchHealth(ctx)
    expect(made('put').map(({ route, body }) => [route, body])).toEqual([['/channels/c-github-feed/permissions/bot', { type: 1, allow: String(P.SendMessages), deny: '0' }]])
  })

  it('does not try what Discord would refuse, and names it', async () => {
    const { ctx } = await setUp(server(MOST & ~P.SendMessages & ~P.MentionEveryone, (_channels, roles) => {
      roles.find(({ name }) => name === 'Keeper').position = 10
      roles.splice(roles.findIndex(({ name }) => name === 'Automaton'), 1)
    }))
    const found = await inspect(GUILD, ctx)
    expect(found.blocked.length).toBeGreaterThan(5)
    expect(found.blocked.some(({ canFix }: any) => canFix)).toBe(false)
    expect([found.highRoles, found.lostRoles]).toEqual([['Keeper'], ['Automaton']])
    expect(found.silentRoles).toContain('🔔 Releases')
  })

  it('adds the missing tags and keeps the ones of the forum', async () => {
    const { ctx, made } = await setUp(server(MOST, (channels) => { channels.find(({ name }) => name === 'help-and-support').available_tags = [{ id: 'x', name: 'Audio' }] }))
    await repair(GUILD, await inspect(GUILD, ctx), ctx)
    expect(made('patch').map(({ route, body }) => [route, body.available_tags.map(({ name }: any) => name)])).toEqual([['/channels/c-help-and-support', ['Audio', '✅ Solved · Resolvido']]])
  })
})

describe('the forums', () => {
  const post = (id: string, change = {}) => ({ id, name: 'No sound', parent_id: 'c-help-and-support', owner_id: '7', last_message_id: id, applied_tags: [], thread_metadata: {}, ...change })
  const messages = (...authors: object[]) => authors.map((author) => ({ author }))

  it('tells the team once about a post that nobody answered, and never closes it', async () => {
    const [late, answered, fresh] = [idAt(NOW - 6 * DAY, 1), idAt(NOW - 2 * DAY, 2), idAt(NOW - HOUR, 3)]
    const { ctx, sentTo, made } = await setUp({
      'get /guilds/1/threads/active': { threads: [post(late), post(answered), post(fresh), post(idAt(NOW - 9 * DAY), { name: '✅ Done' }), post(idAt(NOW - 9 * DAY, 5), { parent_id: 'c-packs-and-voices' })] },
      [`get /channels/${late}/messages`]: messages({ id: '7' }, { id: 'bot', bot: true }),
      [`get /channels/${answered}/messages`]: messages({ id: '7' }, { id: '8' })
    })
    await tendForums(ctx)
    await tendForums(ctx)
    expect(sentTo('server-logs')).toHaveLength(1)
    expect(sentTo('server-logs')[0].embeds[0].description).toContain(late)
    expect(sentTo('server-logs')[0].embeds[0].description).not.toMatch(new RegExp(`${answered}|${fresh}`))
    expect(made('patch')).toEqual([])
    expect(made('post')).toHaveLength(1)
  })

  it('asks who opened a quiet post, and closes it only if nobody writes', async () => {
    const id = idAt(NOW - 10 * DAY)
    const thread = post(id, { last_message_id: idAt(NOW - 6 * DAY) })
    const asked = idAt(NOW)
    const { ctx, clock, made } = await setUp({
      'get /guilds/1/threads/active': { threads: [thread] }, [`get /channels/${id}/messages`]: messages({ id: '8' }), [`post /channels/${id}/messages`]: { id: asked }
    })
    await tendForums(ctx)
    expect(made('post')[0].body.allowed_mentions).toEqual({ users: ['7'] })
    thread.last_message_id = asked
    clock.now += 2 * DAY
    await tendForums(ctx)
    expect([made('post').length, made('patch').length]).toEqual([1, 0])
    clock.now += 2 * DAY
    await tendForums(ctx)
    expect(made('patch').map(({ body }) => body)).toEqual([{ archived: true }])
  })

  it('starts over when somebody writes, and leaves alone what waits for a fix', async () => {
    const id = idAt(NOW - 10 * DAY)
    const thread = post(id, { last_message_id: idAt(NOW + DAY) })
    const { ctx, clock, state, made } = await setUp({ 'get /guilds/1/threads/active': { threads: [thread] } })
    await state.write('posts', id, { isAnswered: true, asked: idAt(NOW), isTold: true })
    clock.now += 4 * DAY
    await tendForums(ctx)
    expect([made('post'), made('patch')]).toEqual([[], []])
    await state.write('tracked', id, { phase: 'open' })
    clock.now += 30 * DAY
    await tendForums(ctx)
    expect([made('post'), made('patch')]).toEqual([[], []])
  })
})

describe('an issue tied to a post', () => {
  const closedAt = '2027-01-13T10:00:02Z'
  const github = (issue: object) => vi.fn(async () => Response.json([issue], { headers: { etag: '"1"' } }))
  const thread = { id: 't1', name: 'No sound', owner_id: '7', parent_id: 'c-help-and-support' }

  it('is told when it is fixed, and again when the version with it is out', async () => {
    const { ctx, clock, state, made } = await setUp({ 'get /channels/t1': thread }, { fetch: github({ number: 4, closed_at: closedAt, state_reason: 'completed' }) })
    await state.write('tracked', 't1', { repo: APP, number: 4, phase: 'open' })
    await state.write('latest', APP, { tag: 'v0.4.0', at: '2027-01-13T10:05:00Z', codeAt: '2027-01-13T09:00:00Z' })
    await followIssues(ctx)
    clock.now += HOUR
    await followIssues(ctx)
    // v0.4.0 came out after the fix, but its code is older
    expect(made('post')).toHaveLength(1)
    await state.write('latest', APP, { tag: 'v0.4.1', at: '2027-01-13T10:10:00Z', codeAt: '2027-01-13T10:00:00Z' })
    await followIssues(ctx)
    expect(made('post')[1].body).toMatchObject({ content: '<@7>', allowed_mentions: { users: ['7'] } })
    expect(made('post')[1].body.embeds[0].description).toContain('v0.4.1')
    expect(made('patch')[0].body.name).toBe('✅ No sound')
    expect(state.notes('tracked')).toEqual([])
  })

  it('says when it was closed without a change, and asks GitHub at most every 15 minutes', async () => {
    const fetch = github({ number: 5, closed_at: closedAt })
    const { ctx, state, made } = await setUp({}, { fetch })
    await state.write('tracked', 't1', { repo: APP, number: 4, phase: 'open' })
    await followIssues(ctx)
    await followIssues(ctx)
    expect(fetch).toHaveBeenCalledOnce()
    const other = await setUp({}, { fetch: github({ number: 4, closed_at: closedAt, state_reason: 'not_planned' }) })
    await other.state.write('tracked', 't1', { repo: APP, number: 4, phase: 'open' })
    await followIssues(other.ctx)
    expect(made('post')).toEqual([])
    expect(other.made('post')[0].body.embeds[0].description).toContain('without a change')
    expect(other.state.notes('tracked')).toEqual([])
  })
})

describe('a release', () => {
  const changelog = '# Changelog\n\n## [0.3.1] - 2027-01-13\n\n### Fixed\n\n- One thing.\n'
  const latest = (hours: number) => ({ tag: 'v0.3.1', at: new Date(NOW - hours * HOUR).toISOString() })

  it('is announced once when the workflow did not do it, but not right away and not when it is old', async () => {
    const fetch = vi.fn(async () => new Response(changelog))
    const { ctx, state, sentTo } = await setUp({}, { fetch })
    await state.write('latest', APP, latest(0.1))
    await heraldRelease(ctx)
    expect(fetch).not.toHaveBeenCalled()
    await state.write('latest', APP, latest(16))
    await heraldRelease(ctx)
    await heraldRelease(ctx)
    expect(sentTo('announcements')).toHaveLength(1)
    expect(sentTo('changelog').length).toBeGreaterThan(0)

    const old = await setUp({}, { fetch })
    await old.state.write('latest', APP, latest(24 * 8))
    await heraldRelease(old.ctx)
    expect(old.made('post')).toEqual([])
  })
})

describe('a playtest', () => {
  it('is reminded, opened, closed and remembered', async () => {
    const start = NOW + 2 * HOUR
    const event = { id: 'e', name: 'The Haunting', status: 1, scheduled_start_time: new Date(start).toISOString(), scheduled_end_time: new Date(start + 3 * HOUR).toISOString() }
    const { ctx, clock, state, sentTo, made } = await setUp({
      'get /guilds/1/scheduled-events': () => [event], 'patch /guilds/1/scheduled-events/e': ({ body }: any) => void (event.status = body.status)
    })
    await state.write('playtests', 'e', { title: event.name, channel: 'announcements', ping: 'playtests' })
    for (const time of [NOW, start - 0.5 * HOUR, start - 0.4 * HOUR, start, start + HOUR, start + 3 * HOUR, start + 4 * HOUR]) {
      clock.now = time
      await tendPlaytests(ctx)
    }
    expect(sentTo('announcements').map(({ content }) => content)).toEqual(['<@&r-🔔 Playtests>'])
    expect(made('patch').map(({ body }) => body.status)).toEqual([2, 3])
    expect(sentTo('session-tales')).toHaveLength(1)
    expect(state.notes('playtests')).toEqual([])
  })

  it('is forgotten in silence when it was cancelled, or when nobody came', async () => {
    const { ctx, state, made } = await setUp({ 'get /guilds/1/scheduled-events': [] })
    await state.write('playtests', 'a', { title: 'A', channel: 'announcements' })
    await state.write('playtests', 'b', { title: 'B', channel: 'announcements', openedAt: NOW - 5 * 60_000 })
    await tendPlaytests(ctx)
    expect([made('post'), state.notes('playtests')]).toEqual([[], []])
  })
})

describe('the board', () => {
  it('is one message that changes, and is made again if somebody deletes it', async () => {
    const answers: Record<string, unknown> = {}
    const { ctx, state, sentTo, made, answers: live } = await setUp(answers)
    await keepBoard(ctx)
    await keepBoard(ctx)
    expect([sentTo('welcome-and-rules').length, made('put').length, made('patch').length]).toEqual([1, 1, 0])
    await state.write('latest', APP, { tag: 'v0.4.0', at: '2027-01-12T00:00:00Z' })
    await keepBoard(ctx)
    expect(made('patch')[0].body.embeds[0].description).toContain('v0.4.0')
    live['patch /channels/c-welcome-and-rules/messages/m1'] = () => { throw Object.assign(new Error('Unknown Message'), { code: 10008 }) }
    await state.write('latest', APP, { tag: 'v0.5.0', at: '2027-01-13T00:00:00Z' })
    await keepBoard(ctx)
    expect(sentTo('welcome-and-rules')).toHaveLength(2)
  })
})

describe('the week', () => {
  it('ends on Monday at 15:00 UTC', () => {
    expect(new Date(nextDigest(NOW)).toISOString()).toBe('2027-01-18T15:00:00.000Z')
    expect(new Date(nextDigest(Date.parse('2027-01-18T15:00:00Z'))).toISOString()).toBe('2027-01-25T15:00:00.000Z')
  })

  it('is told once in each lounge, and only when something happened', async () => {
    const { ctx, clock, state, sentTo } = await setUp()
    await writeDigest(ctx)
    clock.now += 6 * DAY
    await writeDigest(ctx)
    expect(sentTo('keepers-lounge')).toEqual([])
    await state.write('week', 'merge:1', { kind: 'merge' })
    clock.now += 7 * DAY
    await writeDigest(ctx)
    await writeDigest(ctx)
    expect(sentTo('keepers-lounge')[0].embeds[0].description).toBe('1 change went into the project.')
    expect(sentTo('salao-dos-guardioes')[0].embeds[0].description).toBe('1 mudança entrou no projeto.')
    expect([sentTo('keepers-lounge').length, state.notes('week')]).toEqual([1, []])
  })

  it('fits in one message', () => {
    const words = { title: 'T', releases: 'R', packs: 'P', sealed: 'S', next: 'N', read: 'read', merges: String, solved: String }
    const week = ['release', 'pack', 'sealed'].flatMap((kind) => Array.from({ length: 50 }, () => ({ kind, title: 'x'.repeat(300), url: `https://discord.com/${'1'.repeat(70)}` })))
    expect(buildDigest(words as any, week, [], GUILD).embeds[0].description.length).toBeLessThan(4096)
  })
})

describe('AutoMod', () => {
  it('makes only the rules that the server does not have', async () => {
    const { ctx, made } = await setUp({ 'get /guilds/1/auto-moderation/rules': [{ trigger_type: 3 }] })
    await raiseWards(ctx)
    expect(made('post').map(({ body }) => body)).toMatchObject([{
      name: 'Archivist · Mentions', trigger_type: 5, enabled: true, exempt_roles: ['r-Archivist', 'r-Maintainer'],
      actions: [{ type: 1 }, { type: 2, metadata: { channel_id: 'c-server-logs' } }]
    }])
  })
})
