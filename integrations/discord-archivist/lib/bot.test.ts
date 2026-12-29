import { EventEmitter } from 'node:events'
import { WebSocketShardEvents } from '@discordjs/ws'
import { GatewayDispatchEvents } from 'discord-api-types/v10'
import { describe, expect, it, vi } from 'vitest'
import { createBot, createOnce } from './bot.mjs'
import { COMMUNITY_COMMANDS, GLOBAL_COMMANDS } from './commands.mjs'
import { rollDie } from './dice.mjs'
import { fakeDiscord, GUILD, ROLES } from './fake-discord'
import { wireGatewayManager } from './gateway.mjs'
import { parseWhen } from './playtest.mjs'
import { ARCHETYPES, buildVoiceFile } from './voices.mjs'

const COMMANDS = [...GLOBAL_COMMANDS, ...COMMUNITY_COMMANDS]

/* eslint-disable @typescript-eslint/no-explicit-any */
const MANAGER = ['r-Maintainer']
const USER = { id: '7', username: 'keeper' }

async function setUp(answers = {}, extra = {}) {
  const discord = await fakeDiscord(answers)
  const warn = vi.fn()
  const bot = createBot({ ...discord, warn, ...extra })
  let ids = 0
  const interact = async (interaction: any) => {
    const id = `i${++ids}`
    const before = discord.calls.length
    await bot.dispatch({
      t: GatewayDispatchEvents.InteractionCreate,
      d: { id, token: 'token', application_id: 'app', guild_id: GUILD, locale: 'en-US', member: { user: USER, roles: [], permissions: '0' }, ...interaction }
    })
    const calls = discord.calls.slice(before)
    return { calls, answer: calls.find(({ route }) => route === `/interactions/${id}/token/callback`)?.body, edit: calls.findLast(({ route }) => route.startsWith('/webhooks/app/token'))?.body }
  }
  const command = (name: string, options: Record<string, unknown> = {}, change: any = {}) =>
    interact({ type: 2, ...change, data: { name, options: Object.entries(options).map(([key, value]) => ({ name: key, value })), ...change.data } })
  const press = (custom_id: string, message: any = { id: 'm', embeds: [] }, change: any = {}) => interact({ type: 3, message, ...change, data: { custom_id, ...change.data } })
  return { ...discord, bot, warn, interact, command, press }
}
const as = (roles: string[], permissions = '0') => ({ member: { user: USER, roles, permissions } })

describe('the commands', () => {
  it('are in both languages, within the limits of Discord', () => {
    const check = (item: any) => {
      expect(item.name.length).toBeLessThanOrEqual(item.type === 3 && !item.description ? 32 : 100)
      if (item.description !== undefined) {
        expect(item.name).toMatch(/^[a-z-]{1,32}$/)
        for (const text of [item.description, item.description_localizations?.['pt-BR']]) expect(text?.length, item.name).toSatisfy((size: number) => size > 0 && size <= 100)
      }
      for (const choice of item.choices ?? []) expect(Math.max(choice.name.length, choice.name_localizations?.['pt-BR'].length ?? 0)).toBeLessThanOrEqual(100)
      expect((item.choices ?? []).length).toBeLessThanOrEqual(25)
      item.options?.forEach(check)
    }
    COMMANDS.forEach(check)
    expect(new Set(COMMANDS.map(({ name }) => name)).size).toBe(COMMANDS.length)
    expect(COMMANDS.filter((command: any) => command.default_member_permissions).map(({ name }) => name)).toEqual(['announce', 'news', 'playtest', 'Approve · Sound Alchemist', 'track', 'health', 'Make an issue on GitHub'])
  })

  it('all answer, in the language of who asks, and mention nobody', async () => {
    const { command, warn } = await setUp()
    const options: Record<string, object> = {
      manual: { chapter: 'foundry-vtt' }, roll: { skill: 50 }, sanity: { points: 50, loss: 10 }, 'voice-recipe': { archetype: 'random' }
    }
    for (const name of ['download', 'manual', 'pack-check', 'roles', 'roll', 'bout', 'sanity', 'phobia', 'mania', 'voice-recipe', 'diagnose']) {
      const [en, pt] = [await command(name, options[name] as any), await command(name, options[name] as any, { locale: 'pt-BR' })].map(({ answer }) => answer)
      for (const { type, data } of [en, pt]) {
        expect(type, name).toBe(4)
        expect(data.allowed_mentions).toEqual({ parse: [] })
        expect(JSON.stringify(data)).not.toContain('undefined')
      }
      expect(JSON.stringify(en), name).not.toBe(JSON.stringify(pt))
    }
    expect(warn).not.toHaveBeenCalled()
  })

  it('tell who asked when something breaks, and keep the bot up', async () => {
    const { command, warn } = await setUp({}, { random: () => { throw new Error('dice lost') } })
    const { answer } = await command('roll', { skill: 50 })
    expect(answer.data).toMatchObject({ flags: 64, content: expect.stringContaining('broke') })
    expect(warn).toHaveBeenCalledWith(expect.stringContaining('roll'), 'dice lost')
  })
})

it('has fair dice: every face comes, and none beyond the last', () => {
  const faces = new Set(Array.from({ length: 5000 }, () => rollDie(10)))
  expect([...faces].toSorted((a, b) => a - b)).toEqual([1, 2, 3, 4, 5, 6, 7, 8, 9, 10])
})

describe('the pushed roll', () => {
  const rolled = async (random: () => number) => {
    const context = await setUp({}, { random })
    const { answer } = await context.command('roll', { skill: 40, name: 'Spot Hidden' })
    const { components, embeds } = answer.data
    return { ...context, message: { id: 'roll', embeds }, id: components[0].components[0].custom_id }
  }

  it('is only for who rolled, and only once', async () => {
    const { press, message, id } = await rolled(() => 0.6)
    const stranger = await press(id, message, { member: { user: { id: '8' }, roles: [], permissions: '0' } })
    expect(stranger.answer).toMatchObject({ type: 4, data: { flags: 64 } })
    const first = await press(id, message)
    expect(first.answer).toMatchObject({ type: 7, data: { components: [] } })
    expect(first.answer.data.embeds[0].title).toBe('Spot Hidden · 61 → 61')
    expect(first.answer.data.embeds[0].description).toContain('Pushed roll: Failure')
    expect(first.answer.data.embeds[0].footer.text).toContain('hold R')
    expect((await press(id, message)).answer.type).toBe(6)
  })
})

describe('a notice', () => {
  const form = (values: Record<string, string>) => ({ type: 5, data: { custom_id: 'announce_form:official:announcements:crimson:releases', components: Object.entries(values).map(([custom_id, value]) => ({ type: 18, component: { type: 4, custom_id, value } })) } })

  it('is only for the team, whatever the server shows', async () => {
    const { command, interact, press, sentTo } = await setUp()
    for (const { answer } of [await command('announce'), await interact(form({ title: 'x', en: 'x' })).then(() => press('announce_go:publish:announcements:none', { id: 'p', embeds: [{ description: 'x' }] })), await command('playtest', { title: 'x', when: '2099-01-01 20:00' })]) {
      expect(answer.data).toMatchObject({ flags: 64, content: expect.stringContaining('Maintainer') })
    }
    // The bot has almost the same name as the role
    expect((await command('announce', {}, as(['r-Tenebrisona Archivist']))).answer.data.content).toContain('Maintainer')
    expect((await command('announce', {}, as(MANAGER))).answer).toMatchObject({ type: 9, data: { custom_id: 'announce_form:official:announcements:lamp:none' } })
    expect((await command('announce', { channel: 'salao' }, as([], '8'))).answer.data.custom_id).toContain(':salao:')
    expect(sentTo('announcements')).toEqual([])
  })

  it('has a form that Discord accepts', async () => {
    const { command } = await setUp()
    for (const locale of ['en-US', 'pt-BR']) {
      const { data } = (await command('news', { kind: 'mythos' }, { ...as(MANAGER), locale })).answer
      expect(data.title.length).toBeLessThanOrEqual(45)
      expect(data.components).toHaveLength(5)
      for (const { label, description = '' } of data.components) expect([label.length <= 45, description.length <= 100]).toEqual([true, true])
    }
  })

  it('goes from the form to a private preview, and only then to the channel', async () => {
    const { interact, press, sentTo, crossposts } = await setUp()
    const { answer } = await interact({ ...form({ title: 'Hello', en: 'Rain @everyone', pt: 'Chuva', link: 'http://plain.example', image: 'https://example.com/a.png' }), ...as(MANAGER) })
    expect(answer.data).toMatchObject({ flags: 64, content: expect.stringMatching(/🔔 Releases[\s\S]*link/) })
    expect(answer.data.embeds).toMatchObject([{ title: 'Hello', description: 'Rain @everyone', color: 0xb8321f }, { description: 'Chuva', image: { url: 'https://example.com/a.png' } }])
    expect(sentTo('announcements')).toEqual([])

    const preview = { id: 'preview', embeds: answer.data.embeds.map((embed: any) => ({ ...embed, type: 'rich', content_scan_version: 1 })) }
    const { edit } = await press('announce_go:crosspost:announcements:releases', preview, as(MANAGER))
    const [sent] = sentTo('announcements')
    expect(sent).toMatchObject({ content: '<@&r-🔔 Releases>', allowed_mentions: { roles: ['r-🔔 Releases'] }, embeds: [{ title: 'Hello' }, {}] })
    expect(sent.embeds[0]).not.toHaveProperty('type')
    expect(edit.content).toContain('https://discord.com/channels/1/c-announcements/m1')
    expect(crossposts()).toEqual(['/channels/c-announcements/messages/m1/crosspost'])
    await press('announce_go:crosspost:announcements:releases', preview, as(MANAGER))
    expect(sentTo('announcements')).toHaveLength(1)
  })

  it('needs a text, can be thrown away, and can be tried again', async () => {
    let isDown = true
    const { interact, press, sentTo } = await setUp({ 'post /channels/c-announcements/messages': () => { if (isDown) throw new Error('down'); return { id: 'x', channel_id: 'c' } } })
    expect((await interact({ ...form({ title: 'x' }), ...as(MANAGER) })).answer.data.embeds).toBeUndefined()
    expect((await press('announce_go:cancel')).answer).toMatchObject({ type: 7, data: { embeds: [], components: [] } })
    const preview = { id: 'p', embeds: [{ description: 'x', color: 1 }] }
    expect((await press('announce_go:publish:announcements:none', preview, as(MANAGER))).edit).toMatchObject({ flags: 64, content: expect.stringContaining('try again') })
    isDown = false
    await press('announce_go:publish:announcements:none', preview, as(MANAGER))
    expect(sentTo('announcements')).toHaveLength(2)
  })
})

describe('a playtest', () => {
  it('reads the clock of a place, also when it changes', () => {
    const read = (text: string, zone: string) => parseWhen(text, zone)?.toISOString() ?? null
    expect(read('2027-01-15 20:00', 'America/Sao_Paulo')).toBe('2027-01-15T23:00:00.000Z')
    expect(read('15/01/2027 20:00', 'America/Sao_Paulo')).toBe('2027-01-15T23:00:00.000Z')
    expect(read('2027-07-15 20:00', 'America/New_York')).toBe('2027-07-16T00:00:00.000Z')
    expect(read('2027-03-14 01:30', 'America/New_York')).toBe('2027-03-14T06:30:00.000Z')
    expect(read('2027-03-14 03:30', 'America/New_York')).toBe('2027-03-14T07:30:00.000Z')
    // The clock jumps from 2:00 to 3:00
    for (const text of ['2027-03-14 02:30', '2027-02-30 20:00', '2027-01-15 24:00', '2027-01-15 20:60', 'tomorrow', '']) expect(read(text, 'America/New_York'), text).toBeNull()
  })

  it('makes the event at the table and invites', async () => {
    const { command, sentTo, calls } = await setUp({ 'post /guilds/1/scheduled-events': { id: 'e1' } }, { now: () => Date.parse('2027-01-01') })
    expect((await command('playtest', { title: 'Night', when: '2026-12-31 20:00' }, as(MANAGER))).answer.data.flags).toBe(64)
    await command('playtest', { title: 'Night', when: '2027-01-15 20:00', ping: 'playtests', hours: 2 }, { ...as(MANAGER), locale: 'pt-BR' })
    const events = calls.filter(({ route }) => route === '/guilds/1/scheduled-events')
    expect(events).toHaveLength(1)
    expect(events[0].body).toMatchObject({
      channel_id: 'c-🎲 Arkham Table (Playtest)', entity_type: 2, privacy_level: 2, scheduled_start_time: '2027-01-15T23:00:00.000Z', scheduled_end_time: '2027-01-16T01:00:00.000Z'
    })
    expect(sentTo('announcements')[0]).toMatchObject({ content: '<@&r-🔔 Playtests>', components: [{ components: [{ url: 'https://discord.com/events/1/e1' }] }] })
  })

  it('says that the event exists when the invitation fails', async () => {
    const { command } = await setUp({ 'post /guilds/1/scheduled-events': { id: 'e1' }, 'post /channels/c-announcements/messages': () => { throw new Error('no') } })
    const { edit } = await command('playtest', { title: 'Night', when: '2099-01-15 20:00' }, as(MANAGER))
    expect(edit.content).toContain('https://discord.com/events/1/e1')
  })
})

describe('an approval', () => {
  const message = { id: 'post', content: 'My voice, CC0', author: { id: '20' }, attachments: [{ filename: 'v.json', size: 900, url: 'https://cdn.discordapp.com/v.json' }] }
  const thread = { id: 'post', name: 'My voice', parent_id: 'c-packs-and-voices', applied_tags: ['t-voice'] }
  const file = JSON.stringify(buildVoiceFile(ARCHETYPES['wall-whisper'], 'en-US'))
  const approve = async (change: { message?: object; thread?: object; file?: string; answers?: object } = {}) => {
    const fetch = vi.fn(async () => new Response(change.file ?? file))
    const forum = { id: 'c-packs-and-voices', name: 'packs-and-voices', available_tags: [{ id: 't-voice', name: 'Voice Preset' }, { id: 't-by', name: 'CC BY 4.0' }] }
    const context = await setUp({ 'get /channels/post': { ...thread, ...change.thread }, 'get /channels/c-packs-and-voices': forum, ...change.answers }, { fetch })
    const use = (who = as(MANAGER)) => context.command('Approve · Sound Alchemist', {}, { ...who, channel_id: 'post', data: { target_id: 'post', resolved: { messages: { post: { ...message, ...change.message } } } } })
    return { ...context, use, fetch, given: () => context.calls.filter(({ method }) => method === 'put').map(({ route }) => route) }
  }

  it('gives the seal, marks the post and tells both lounges, once', async () => {
    const { use, given, calls, sentTo } = await approve()
    await use()
    expect(given()).toEqual(['/guilds/1/members/20/roles/r-Sound%20Alchemist'])
    expect(calls.filter(({ route }) => route === '/channels/post/messages')).toHaveLength(1)
    expect(sentTo('keepers-lounge')[0].embeds[0].url).toBe('https://discord.com/channels/1/post/post')
    expect(sentTo('salao-dos-guardioes')).toHaveLength(1)
    expect((await use()).edit.content).toContain('already')
    expect(given()).toHaveLength(1)
  })

  it('refuses what is not a valid creation, and who is not of the team', async () => {
    const cases: [Parameters<typeof approve>[0], string][] = [
      [{ message: { id: 'reply' } }, 'first message'], [{ thread: { parent_id: null } }, 'first message'], [{ message: { author: { id: '1', bot: true } } }, 'bot'],
      [{ message: { content: 'My voice' } }, 'license'], [{ file: '{' }, 'JSON'], [{ file: file.replace('"echo_delay_ms": 180', '"echo_delay_ms": 9999').replace('"echo_delay_ms":180', '"echo_delay_ms":9999') }, 'echo\\_delay\\_ms'.replaceAll('\\', '')],
      [{ message: { attachments: [{ filename: 'v.json', size: 1, url: 'https://evil.example/v.json' }] } }, 'size']
    ]
    for (const [change, reason] of cases) {
      const { use, given } = await approve(change)
      expect((await use()).edit.content, reason).toContain(reason)
      expect(given()).toEqual([])
    }
    const { use, given, fetch } = await approve()
    expect((await use(as([]))).answer.data.content).toContain('Maintainer')
    expect(given()).toEqual([])
    expect(fetch).not.toHaveBeenCalled()
  })

  it('takes the license from a tag', async () => {
    const { use, given } = await approve({ message: { content: '' }, thread: { applied_tags: ['t-by'] } })
    await use()
    expect(given()).toHaveLength(1)
  })
})

describe('the Sealed Archive', () => {
  const candle = { t: GatewayDispatchEvents.MessageReactionAdd, d: { guild_id: GUILD, channel_id: 'c-session-tales', message_id: 'tale', emoji: { id: null, name: '🕯️' } } }
  const tale = (count: number, change = {}) => ({ id: 'tale', content: 'They opened the door.', author: { id: '20' }, reactions: [{ count: 9, emoji: { id: null, name: '🔥' } }, { count, emoji: { id: null, name: '🕯' } }], ...change })

  it('seals with five candles, and only once', async () => {
    const { bot, answers, sentTo } = await setUp({ 'get /channels/c-session-tales/messages/tale': tale(4) })
    await bot.dispatch(candle)
    expect(sentTo('keepers-lounge')).toEqual([])
    answers['get /channels/c-session-tales/messages/tale'] = tale(5)
    await Promise.all([bot.dispatch(candle), bot.dispatch(candle)])
    await bot.dispatch(candle)
    expect(sentTo('keepers-lounge')).toHaveLength(1)
    expect(sentTo('keepers-lounge')[0].embeds[0]).toMatchObject({ url: 'https://discord.com/channels/1/c-session-tales/tale', description: expect.stringContaining('They opened the door.') })
  })

  it('works without the text, inside a thread, and ignores other emojis, channels and bots', async () => {
    const thread = { ...candle, d: { ...candle.d, channel_id: 'thread' } }
    const answers = { 'get /channels/thread': { parent_id: 'c-soundcraft-and-scenes' }, 'get /channels/thread/messages/tale': tale(5, { content: '' }) }
    const inThread = await setUp(answers)
    await inThread.bot.dispatch(thread)
    expect(inThread.sentTo('keepers-lounge')[0].embeds[0].description).toMatch(/^<@20>/)

    const { bot, sentTo } = await setUp({ 'get /channels/c-session-tales/messages/tale': tale(5, { author: { id: 'b', bot: true } }) })
    for (const change of [{}, { emoji: { id: null, name: '🔥' } }, { emoji: { id: '5', name: '🕯️' } }, { channel_id: 'c-announcements' }]) await bot.dispatch({ ...candle, d: { ...candle.d, ...change } })
    expect(sentTo('keepers-lounge')).toEqual([])
  })
})

describe('the everyday work', () => {
  it('gives and takes back a seal of the panel', async () => {
    const { press, calls } = await setUp()
    await press('archivist_role:packs')
    await press('archivist_role:packs', undefined, as([ROLES.find(({ name }) => name.includes('Packs'))!.id]))
    expect(calls.filter(({ route }) => route.includes('/members/7/roles/')).map(({ method }) => method)).toEqual(['put', 'delete'])
    expect((await press('archivist_role:maintainer')).calls.some(({ route }) => route.includes('/members/'))).toBe(false)
    expect((await press('gone:1')).answer.data.flags).toBe(64)
  })

  it('lets only the author and the team close a post', async () => {
    const answers = { 'get /channels/help': { id: 'help', owner_id: '20', parent_id: 'c-help-and-support', name: 'No sound', applied_tags: ['a'] }, 'get /channels/c-help-and-support': { available_tags: [{ id: 's', name: 'Solved' }] } }
    const { press, calls } = await setUp(answers)
    const at = { channel_id: 'help' }
    const changes = () => calls.filter(({ method, route }) => method === 'patch' && route === '/channels/help').map(({ body }) => body)
    await press('archivist_thread:solve', undefined, at)
    expect(changes()).toEqual([])
    await press('archivist_thread:solve', undefined, { ...at, ...as([], String(1 << 13)) })
    await press('archivist_thread:solve', undefined, { ...at, member: { user: { id: '20' }, roles: [], permissions: '0' } })
    expect(changes()).toEqual(Array(2).fill({ applied_tags: ['s', 'a'], name: '✅ No sound' }))
  })

  it('walks through every page of the diagnosis', async () => {
    const { command, press } = await setUp()
    const start = (await command('diagnose')).answer.data
    for (const { value } of start.components[0].components[0].options) {
      const topic = (await press('diagnose:topic', undefined, { data: { values: [value] } })).answer.data
      const { custom_id, options } = topic.components[0].components[0]
      for (const option of options) {
        const { embeds, components } = (await press(custom_id, undefined, { data: { values: [option.value] } })).answer.data
        expect(embeds[0].description).toMatch(/^1\. .+\n2\. /)
        expect(components[1].components[1].url).toMatch(/^https:/)
      }
    }
    expect((await press('diagnose:topic', undefined, { data: { values: ['x'] } })).answer.type).toBe(7)
  })

  it('greets a new post and a new member, but not its own posts', async () => {
    vi.useFakeTimers()
    const { bot, calls, sentTo } = await setUp()
    const post = { t: GatewayDispatchEvents.ThreadCreate, d: { id: 'new', guild_id: GUILD, parent_id: 'c-help-and-support', newly_created: true, owner_id: '7' } }
    for (const change of [{}, { newly_created: undefined }, { owner_id: 'bot' }, { parent_id: 'c-announcements' }]) {
      const done = bot.dispatch({ ...post, d: { ...post.d, ...change } })
      await vi.runAllTimersAsync()
      await done
    }
    vi.useRealTimers()
    expect(calls.filter(({ route }) => route === '/channels/new/messages')).toHaveLength(1)
    await bot.dispatch({ t: GatewayDispatchEvents.GuildMemberAdd, d: { guild_id: GUILD, user: USER } })
    expect(calls.some(({ method, route }) => method === 'put' && route === '/guilds/1/members/7/roles/r-Keeper')).toBe(true)
    expect(sentTo('server-logs')).toHaveLength(1)
  })

  it('reads the channels again only after they change', async () => {
    const { bot, command, calls } = await setUp()
    const reads = () => calls.filter(({ route }) => route === '/guilds/1/roles').length
    await command('announce')
    await command('announce')
    expect(reads()).toBe(1)
    await bot.dispatch({ t: GatewayDispatchEvents.GuildRoleUpdate, d: { guild_id: GUILD } })
    await command('announce')
    expect(reads()).toBe(2)
  })
})

describe('the connection', () => {
  it('gets the data straight from the events of @discordjs/ws 2, and outlives a handler that fails', async () => {
    const manager = new EventEmitter()
    const [onReady, onWarning, onFatal] = [vi.fn(), vi.fn(), vi.fn()]
    const onDispatch = vi.fn().mockRejectedValueOnce(new Error('broken'))
    wireGatewayManager(manager, { onReady, onDispatch, onWarning, onFatal })
    manager.emit(WebSocketShardEvents.Ready, { user: { id: '1' } }, 0)
    manager.emit(WebSocketShardEvents.Dispatch, { t: 'A', d: {} }, 0)
    manager.emit(WebSocketShardEvents.Dispatch, { t: 'B', d: {} }, 0)
    manager.emit(WebSocketShardEvents.Error, new Error('gateway'), 0)
    manager.emit(WebSocketShardEvents.SocketError, new Error('socket'), 0)
    await vi.waitFor(() => expect(onWarning).toHaveBeenCalledTimes(3))
    expect(onReady).toHaveBeenCalledWith({ user: { id: '1' } }, 0)
    expect(onDispatch.mock.calls.map(([payload]) => payload.t)).toEqual(['A', 'B'])
    manager.emit(WebSocketShardEvents.Closed, 1006, 0)
    expect(onFatal).not.toHaveBeenCalled()
    manager.emit(WebSocketShardEvents.Closed, 4014, 0)
    expect(onFatal).toHaveBeenCalledWith(expect.stringContaining('Server Members Intent'))
  })

  it('remembers a click for a while', () => {
    const once = createOnce(2)
    expect([once('a'), once('a'), once('b'), once('c'), once('a')]).toEqual([true, false, true, true, true])
    once.forget('a')
    expect(once('a')).toBe(true)
  })
})
