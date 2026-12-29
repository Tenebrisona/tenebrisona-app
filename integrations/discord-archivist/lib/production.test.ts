import { existsSync, readFileSync } from 'node:fs'
import { mkdtemp, readFile, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { dirname, join, posix } from 'node:path'
import { GatewayDispatchEvents, PermissionFlagsBits } from 'discord-api-types/v10'
import { describe, expect, it, vi } from 'vitest'
import { createBot } from './bot.mjs'
import { COMMUNITY_COMMANDS, GLOBAL_COMMANDS, syncCommands } from './commands.mjs'
import { readConfig } from './config.mjs'
import { CHANNELS, fakeDiscord, GUILD } from './fake-discord'
import { createFeed } from './github-feed.mjs'
import { ensureSealedArchive, shelfOverwrites } from './sealed-archive.mjs'
import { createShutdown } from './shutdown.mjs'
import { openState } from './state.mjs'

/* eslint-disable @typescript-eslint/no-explicit-any */
const OTHER = '2'

describe('the two lists of commands', () => {
  it('sends the table to the world, and keeps the rest at home', () => {
    expect(GLOBAL_COMMANDS.map(({ name }) => name).toSorted()).toEqual(['bout', 'diagnose', 'download', 'mania', 'manual', 'phobia', 'roll', 'sanity', 'voice-recipe'])
    expect(COMMUNITY_COMMANDS.map(({ name }) => name).toSorted()).toEqual(['Approve · Sound Alchemist', 'Make an issue on GitHub', 'Report to the team', 'announce', 'health', 'news', 'pack-check', 'playtest', 'roles', 'table', 'track'])
    for (const command of GLOBAL_COMMANDS) expect(command).toMatchObject({ integration_types: [0, 1], contexts: [0, 1, 2] })
    for (const command of COMMUNITY_COMMANDS) expect(command).not.toHaveProperty('contexts')
  })

  it('replaces the old lists, and empties the ones of other servers', async () => {
    const { rest, calls } = await fakeDiscord()
    const [log, warn] = [vi.fn(), vi.fn()]
    await syncCommands({ rest, applicationId: 'app', guildIds: [GUILD, OTHER], communityGuildId: GUILD, log, warn })
    expect(calls.map(({ method, route, body }) => [method, route, body.length])).toEqual([
      ['put', '/applications/app/commands', 9], ['put', '/applications/app/guilds/1/commands', 11], ['put', '/applications/app/guilds/2/commands', 0]
    ])
    expect(warn).not.toHaveBeenCalled()
  })

  it('has no community commands without the id, and says what to turn on when Discord refuses', async () => {
    const { rest, calls } = await fakeDiscord({ 'put /applications/app/commands': () => { throw new Error('no') } })
    const warn = vi.fn()
    await syncCommands({ rest, applicationId: 'app', guildIds: [GUILD], communityGuildId: undefined, log: () => {}, warn })
    expect(calls.at(-1)).toMatchObject({ route: '/applications/app/guilds/1/commands', body: [] })
    expect(warn).toHaveBeenCalledWith(expect.stringContaining('User Install'))
  })
})

/** What each command needs to run. */
const OPTIONS: Record<string, Record<string, unknown>> = {
  manual: { chapter: 'voices' }, roll: { skill: 40 }, sanity: { points: 50 }, 'voice-recipe': { archetype: 'random' }
}
async function away(place: object, extra = {}) {
  const discord = await fakeDiscord()
  const warn = vi.fn()
  const bot = createBot({ ...discord, warn, random: () => 0.6, ...extra })
  let ids = 0
  const interact = async (interaction: object) => {
    await bot.dispatch({ t: GatewayDispatchEvents.InteractionCreate, d: { id: `i${++ids}`, token: 'token', application_id: 'app', locale: 'en-US', ...place, ...interaction } })
    return discord.calls.at(-1)!.body
  }
  const command = (name: string) => interact({ type: 2, data: { name, options: Object.entries(OPTIONS[name] ?? {}).map(([key, value]) => ({ name: key, value })) } })
  return { ...discord, bot, warn, interact, command }
}
const ADMIN = { user: { id: '7', username: 'keeper' }, roles: ['r-Maintainer'], permissions: '8' }

describe('away from the community server', () => {
  it('answers every table command in a private conversation, where there is no server and no member', async () => {
    const { command, warn } = await away({ user: { id: '7' }, context: 1 })
    for (const { name } of GLOBAL_COMMANDS) expect(await command(name), name).toMatchObject({ type: 4, data: { embeds: [{}] } })
    expect(warn).not.toHaveBeenCalled()
  })

  it('knows who rolled in a private conversation', async () => {
    const { command, interact } = await away({ user: { id: '7' }, context: 1 })
    const { data } = await command('roll')
    const { custom_id } = data.components[0].components[0]
    const press = (id: string) => interact({ type: 3, user: { id }, message: { id: 'roll', embeds: data.embeds }, data: { custom_id } })
    expect(await press('8')).toMatchObject({ type: 4, data: { flags: 64 } })
    expect(await press('7')).toMatchObject({ type: 7, data: { components: [] } })
  })

  it.each([['another server', { guild_id: OTHER, member: ADMIN }], ['a private conversation', { user: { id: '7' } }]])('refuses the tools of the community in %s', async (_place, place) => {
    const { interact, command, calls } = await away(place)
    const refusal = { type: 4, data: { flags: 64, content: expect.stringContaining('community server') } }
    for (const { name } of COMMUNITY_COMMANDS) expect(await command(name), name).toMatchObject(refusal)
    for (const custom_id of ['archivist_role:keeper', 'archivist_thread:solve', 'announce_go:publish:announcements:none']) {
      expect(await interact({ type: 3, message: { id: 'm', embeds: [] }, data: { custom_id } }), custom_id).toMatchObject(refusal)
    }
    expect(await interact({ type: 5, data: { custom_id: 'announce_form:official:announcements:lamp:none', components: [] } })).toMatchObject(refusal)
    expect(calls.every(({ route }) => route.startsWith('/interactions/'))).toBe(true)
  })

  it.each([['another server', GUILD, OTHER], ['any server, without the id', undefined, GUILD]])('touches nothing in %s', async (_place, communityGuildId, guild_id) => {
    const { bot, calls } = await away({}, { communityGuildId })
    const events: [string, object][] = [
      [GatewayDispatchEvents.GuildMemberAdd, { user: { id: '7', username: 'x' } }],
      [GatewayDispatchEvents.ThreadCreate, { id: 't', newly_created: true, parent_id: 'c-help-and-support', owner_id: '7' }],
      [GatewayDispatchEvents.MessageReactionAdd, { channel_id: 'c-session-tales', message_id: 'm', emoji: { id: null, name: '🕯️' } }]
    ]
    for (const [t, d] of events) await bot.dispatch({ t, d: { guild_id, ...d } })
    expect(calls).toEqual([])
  })
})

describe('#sealed-archive', () => {
  const { ViewChannel, SendMessages, CreatePublicThreads } = PermissionFlagsBits
  const category = {
    id: 'cat', name: '🏛️ THE VOID ARCHIVES', type: 4,
    permission_overwrites: [{ id: GUILD, type: 0, allow: String(SendMessages), deny: '1024' }, { id: 'r-Maintainer', type: 0, allow: String(SendMessages), deny: '0' }]
  }
  const ensure = async (channels: object[]) => {
    const discord = await fakeDiscord({ 'get /guilds/1/channels': channels })
    const log = vi.fn()
    const done = ensureSealedArchive(GUILD, { ...discord, log })
    return { ...discord, log, done, made: () => discord.calls.filter(({ method }) => method === 'post') }
  }

  it('is made in its category, for everyone to read and only the bot and the team to write', async () => {
    const { done, made } = await ensure([...CHANNELS, category])
    await done
    expect(made()).toHaveLength(1)
    const { route, body } = made()[0]
    expect(route).toBe('/guilds/1/channels')
    expect(body).toMatchObject({ name: 'sealed-archive', type: 0, parent_id: 'cat' })
    expect(body.topic.length).toBeLessThanOrEqual(1024)
    const rule = (id: string) => body.permission_overwrites.find((item: any) => item.id === id)
    expect(BigInt(rule(GUILD).allow) & SendMessages).toBe(0n)
    expect(BigInt(rule(GUILD).deny) & (SendMessages | CreatePublicThreads | 1024n)).toBe(SendMessages | CreatePublicThreads | 1024n)
    expect(rule('r-Maintainer')).toEqual(category.permission_overwrites[1])
    expect(rule('bot')).toMatchObject({ type: 1, deny: '0' })
    expect(BigInt(rule('bot').allow) & (ViewChannel | SendMessages)).toBe(ViewChannel | SendMessages)
  })

  it('is left alone when it exists, also with another way of writing its name', async () => {
    const { done, made } = await ensure([{ id: 's', name: '📜sealed-archive', type: 0 }, category])
    await done
    expect(made()).toEqual([])
  })

  it('is not made outside its category', async () => {
    const { done, made } = await ensure(CHANNELS)
    await expect(done).rejects.toThrow('THE VOID ARCHIVES')
    expect(made()).toEqual([])
  })

  it('starts from nothing when the category has no rules', () => {
    expect(shelfOverwrites([], { guildId: GUILD, botId: 'bot' }).map(({ id }) => id)).toEqual([GUILD, 'bot'])
  })
})

describe('the settings', () => {
  const env = { DISCORD_BOT_TOKEN: 'token', DISCORD_GUILD_ID: '1586515218769641545' }

  it('come from the variables alone', () => {
    expect(readConfig([], {
      ...env, ARCHIVIST_STATE_PATH: '/data/state.json', ARCHIVIST_POST_ROLES_PANEL: '1', ARCHIVIST_MEMBERS_INTENT: '1', ARCHIVIST_REACTIONS_INTENT: 'true',
      ARCHIVIST_ENSURE_CHANNELS: '1', ARCHIVIST_NO_GITHUB: '1', ARCHIVIST_POLL_MINUTES: '30', GITHUB_TOKEN: 'gh'
    })).toEqual({
      token: 'token', communityGuildId: env.DISCORD_GUILD_ID, pollMinutes: 30, githubToken: 'gh', statePath: '/data/state.json',
      postRolesPanel: true, withMembers: true, withReactions: true, ensureChannels: true, isAutopilot: false, withGitHub: false
    })
  })

  it('let the autopilot turn on what it needs', () => {
    expect(readConfig([], { ...env, ARCHIVIST_AUTOPILOT: '1' })).toMatchObject({ isAutopilot: true, ensureChannels: true, postRolesPanel: true, withMembers: false, withReactions: false })
  })

  it('are off by default, and a flag wins over a variable', () => {
    expect(readConfig([], { ...env, ARCHIVIST_MEMBERS_INTENT: '0', ARCHIVIST_POLL_MINUTES: '' }))
      .toMatchObject({ pollMinutes: 15, postRolesPanel: false, withMembers: false, withReactions: false, ensureChannels: false, withGitHub: true, statePath: expect.stringContaining('.cache') })
    expect(readConfig(['--poll-minutes=20', '--with-members', '--with-reactions', '--ensure-channels', '--post-roles-panel', '--no-github'], { ...env, ARCHIVIST_POLL_MINUTES: '60' }))
      .toMatchObject({ pollMinutes: 20, postRolesPanel: true, withMembers: true, withReactions: true, ensureChannels: true, withGitHub: false })
  })

  it('refuses what cannot work', () => {
    expect(() => readConfig([], {})).toThrow('DISCORD_BOT_TOKEN')
    expect(() => readConfig([], { ...env, DISCORD_GUILD_ID: 'Tenebrisona' })).toThrow('DISCORD_GUILD_ID')
    expect(() => readConfig([], { ...env, ARCHIVIST_POLL_MINUTES: 'often' })).toThrow('ARCHIVIST_POLL_MINUTES')
  })
})

describe('the end', () => {
  it('writes the last thing it learned before it leaves', async () => {
    const folder = await mkdtemp(join(tmpdir(), 'archivist-'))
    try {
      const path = join(folder, 'state.json')
      const state = await openState(path)
      const left: string[][] = []
      const shutdown = createShutdown({
        state, warn: vi.fn(), exit: async () => void left.push(JSON.parse(await readFile(path, 'utf8')).seen.sealed),
        parts: [async () => void state.add('sealed', 1), () => Promise.reject(new Error('was not connected'))]
      })
      await Promise.all([shutdown(0), shutdown(0)])
      await vi.waitFor(() => expect(left).toEqual([['1']]))
    } finally {
      await rm(folder, { recursive: true, force: true })
    }
  })

  it('does not wait forever, and leaves even when the disk refuses', async () => {
    const [exit, warn] = [vi.fn(), vi.fn()]
    const state = { flush: () => Promise.reject(new Error('read-only')) }
    await createShutdown({ state, warn, exit, parts: [() => new Promise(() => {})], patienceMs: 5 })(1)
    expect(exit).toHaveBeenCalledExactlyOnceWith(1)
    expect(warn).toHaveBeenCalledWith(expect.any(String), 'read-only')
  })

  it('stops the look at GitHub after the list it is reading', async () => {
    let answer = (_response: Response) => {} // eslint-disable-line @typescript-eslint/no-unused-vars
    const fetch = vi.fn(() => new Promise<Response>((resolve) => { answer = resolve }))
    const feed = createFeed({ ...(await fakeDiscord()), guildId: GUILD, fetch })
    feed.start()
    const stopped = feed.stop()
    answer(Response.json([]))
    await stopped
    expect(fetch).toHaveBeenCalledOnce()
  })
})

describe('the container', () => {
  const root = join(import.meta.dirname, '..', '..', '..')
  const dockerfile = readFileSync(join(root, 'Dockerfile.archivist'), 'utf8')

  it('has every file that the bot imports, and no other from the app', () => {
    const needed = new Set<string>()
    const follow = (file: string) => {
      if (needed.has(file)) return
      needed.add(file)
      const code = readFileSync(join(root, file), 'utf8')
      for (const [, path] of code.matchAll(/^(?:import|export)\s(?!type\s)(?:[^'";]*?\sfrom\s+)?'(\.[^']+)'/gm)) follow(posix.join(posix.dirname(file), path))
    }
    follow('integrations/discord-archivist/index.mjs')
    expect(needed.size).toBeGreaterThan(20)

    const copied = [...dockerfile.matchAll(/^COPY (?!--from)(.+) (\S+)$/gm)].flatMap(([, sources]) => sources.split(' ')).filter((path) => path.includes('/'))
    for (const path of copied) expect(existsSync(join(root, path.includes('*') ? dirname(path) : path)), path).toBe(true)
    const matches = (file: string) => copied.some((path) => (path.includes('*') ? posix.dirname(path) === posix.dirname(file) && file.endsWith('.mjs') : path === file))
    expect([...needed].filter((file) => !matches(file))).toEqual([])
    expect(copied.filter((path) => path.startsWith('src/') && !needed.has(path))).toEqual([])
  })

  it('runs without root, without a port and with the memory in /data', () => {
    expect(dockerfile).toMatch(/^USER node$/m)
    expect(dockerfile).not.toMatch(/^(EXPOSE|VOLUME)/m)
    expect(dockerfile).toContain('ARCHIVIST_STATE_PATH=/data/archivist-state.json')
    expect(dockerfile).toContain('npm ci --omit=dev')
  })
})
