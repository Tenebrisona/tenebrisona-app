import { GatewayDispatchEvents } from 'discord-api-types/v10'
import { describe, expect, it, vi } from 'vitest'
import { createBot } from './bot.mjs'
import { issueUrl, REPORT, TO_ISSUE } from './desk.mjs'
import { guess } from './diagnose.mjs'
import { CHANNELS, fakeDiscord, GUILD, ROLES } from './fake-discord'
import { callRitual, challengeOf, weekOf } from './ritual.mjs'
import { openTables, tendTables } from './tables.mjs'

/* eslint-disable @typescript-eslint/no-explicit-any */
const NOW = Date.parse('2027-01-13T12:00:00Z')
const HOUR = 3_600_000

async function setUp(answers: Record<string, unknown> = {}) {
  const clock = { now: NOW }
  const discord = await fakeDiscord({ 'post /channels/c-keepers-lounge/messages/m1/threads': { id: 'th' }, ...answers })
  const ctx: any = { ...discord, now: () => clock.now, warn: vi.fn() }
  const bot = createBot(ctx)
  let ids = 0
  const interact = async (user: string, interaction: any, roles: string[] = []) => {
    const id = `i${++ids}`
    const before = discord.calls.length
    await bot.dispatch({ t: GatewayDispatchEvents.InteractionCreate, d: { id, token: 'token', application_id: 'app', guild_id: GUILD, channel_id: 'c1', locale: 'en-US', member: { user: { id: user }, roles, permissions: '0' }, ...interaction } })
    const calls = discord.calls.slice(before)
    return { answer: calls.find(({ route }) => route.endsWith('/callback'))?.body, edit: calls.findLast(({ route }) => route.startsWith('/webhooks/'))?.body }
  }
  const open = (user = 'keeper', options = {}) => interact(user, { type: 2, data: { name: 'table', options: Object.entries({ title: 'The *Haunting*', when: '2027-01-13 20:00', seats: 1, ...options }).map(([name, value]) => ({ name, value })) } })
  const press = (user: string, custom_id: string, message: any = { id: 'm1' }, roles: string[] = []) => interact(user, { type: 3, message, data: { custom_id } }, roles)
  const onMessage = (name: string, message: any, roles: string[] = [], extra = {}) => interact('7', { type: 2, data: { type: 3, name, target_id: message.id, resolved: { messages: { [message.id]: message } } }, ...extra }, roles)
  return { ...discord, ctx, clock, bot, open, press, onMessage }
}

describe('a table', () => {
  it('fills its seats, keeps the queue and gives the seat that was left', async () => {
    const { open, press, state, sentTo, calls } = await setUp()
    await open()
    expect(sentTo('keepers-lounge')[0].embeds[0].title).toBe('🎲 The \\*Haunting\\*')
    await Promise.all([press('a', 'table_seat:take'), press('b', 'table_seat:take')])
    expect(state.note('tables', 'm1')).toMatchObject({ players: ['a'], waiting: ['b'], thread: 'th' })
    expect((await press('a', 'table_seat:take')).answer.data.flags).toBe(64)
    expect((await press('keeper', 'table_seat:take')).answer.data.flags).toBe(64)
    await press('a', 'table_seat:leave')
    expect(state.note('tables', 'm1')).toMatchObject({ players: ['b'], waiting: [] })
    expect(calls.at(-1)).toMatchObject({ route: '/channels/th/messages', body: { allowed_mentions: { users: ['b'] } } })
  })

  it('is closed only by who opened it or by the team, and tells who was there', async () => {
    const { open, press, state, calls } = await setUp()
    await open()
    await press('a', 'table_seat:take')
    expect((await press('a', 'table_seat:close')).answer.data.flags).toBe(64)
    expect((await press('keeper', 'table_seat:close')).answer.data.components).toEqual([])
    expect(calls.at(-1)!.body.allowed_mentions).toEqual({ users: ['a'] })
    expect(state.notes('tables')).toEqual([])
    expect((await press('b', 'table_seat:take')).answer).toMatchObject({ type: 7, data: { components: [] } })
  })

  it('refuses a time that passed, and a third table', async () => {
    const { open, state } = await setUp()
    expect((await open('keeper', { when: '2027-01-12 20:00' })).answer.data.flags).toBe(64)
    for (let i = 0; i < 3; i++) await open()
    expect(state.notes('tables')).toHaveLength(2)
  })

  it('is reminded once, shown on the board while it has a seat, and ends by itself', async () => {
    const { open, press, ctx, clock, state, calls } = await setUp()
    await open()
    expect(openTables(ctx)).toHaveLength(1)
    await press('a', 'table_seat:take')
    expect(openTables(ctx)).toEqual([])
    const before = calls.length
    for (const hours of [1, 7.5, 7.6, 9, 14]) {
      clock.now = NOW + hours * HOUR
      await tendTables(ctx)
    }
    expect(calls.slice(before).map(({ method, route }) => [method, route])).toEqual([['post', '/channels/th/messages'], ['patch', '/channels/c-keepers-lounge/messages/m1']])
    expect(calls[before].body.allowed_mentions).toEqual({ users: ['keeper', 'a'] })
    expect(state.notes('tables')).toEqual([])
  })
})

describe('the challenge of the week', () => {
  it('takes 91 weeks to come back', () => {
    expect(new Set(Array.from({ length: 91 }, (_, week) => JSON.stringify(challengeOf(week)))).size).toBe(91)
  })

  it('comes on Thursdays, once, and not late', async () => {
    const { ctx, clock, sentTo } = await setUp()
    const at = async (time: string) => {
      clock.now = Date.parse(time)
      await callRitual(ctx)
      return sentTo('soundcraft-and-scenes').length
    }
    expect(weekOf(Date.parse('2027-01-14T15:00:00Z')) - weekOf(Date.parse('2027-01-14T14:59:00Z'))).toBe(1)
    expect([await at('2027-01-13T12:00:00Z'), await at('2027-01-14T14:59:00Z'), await at('2027-01-14T15:01:00Z'), await at('2027-01-15T15:00:00Z'), await at('2027-01-25T12:00:00Z')]).toEqual([0, 0, 1, 1, 1])
  })
})

describe('the desk of the team', () => {
  const message = { id: 'bad', content: 'secret words', author: { id: '9' } }
  const withLogs = (deny: string) => ({
    'get /guilds/1/channels': CHANNELS.map((channel) => (channel.name === 'server-logs' ? { ...channel, permission_overwrites: [{ id: GUILD, allow: '0', deny }] } : channel)),
    'get /guilds/1/roles': [{ id: GUILD, name: '@everyone', permissions: '1024' }, ...ROLES]
  })

  it('takes a report once, without the text, only when the log is closed', async () => {
    const { onMessage, press, sentTo } = await setUp(withLogs('1024'))
    await onMessage(REPORT, message)
    await onMessage(REPORT, message)
    expect(sentTo('server-logs')).toHaveLength(1)
    const [card] = sentTo('server-logs')
    expect(JSON.stringify(card)).not.toContain('secret words')
    expect(card.allowed_mentions).toEqual({ roles: ['r-Maintainer'] })
    expect((await press('7', 'desk_report:done', { id: 'r', embeds: card.embeds })).answer.data.flags).toBe(64)
    expect((await press('8', 'desk_report:done', { id: 'r', embeds: card.embeds }, ['r-Maintainer'])).answer.data.embeds[0].description).toContain('<@8>')

    const open = await setUp(withLogs('0'))
    expect((await open.onMessage(REPORT, message)).edit.content).toContain('Maintainer')
    expect(open.sentTo('server-logs')).toEqual([])
  })

  it('fills in an issue that fits in an answer, only for the team', async () => {
    const { onMessage } = await setUp()
    const long = { ...message, content: '🕯️ não abre '.repeat(150) }
    expect((await onMessage(TO_ISSUE, long)).answer.data.content).toContain('seal')
    const { content } = (await onMessage(TO_ISSUE, long, ['r-Maintainer'], { channel: { name: 'No sound', parent_id: 'f' } })).answer.data
    expect(content.length).toBeLessThanOrEqual(2000)
    const url = new URL(/<(.+)>/.exec(content)![1])
    expect(url.searchParams.get('title')).toBe('No sound')
    expect(url.searchParams.get('what')).toContain('https://discord.com/channels/')
    expect(new URL(issueUrl('t', 'a & b', 's')).searchParams.get('what')).toBe('a & b\n\ns')
  })

  it('rings once for a crowd, and lets the team pause the invites', async () => {
    const { bot, clock, press, sentTo, calls } = await setUp()
    const arrive = (id: number) => bot.dispatch({ t: GatewayDispatchEvents.GuildMemberAdd, d: { guild_id: GUILD, user: { id: String(id), username: 'x' } } })
    for (let i = 0; i < 7; i++) await arrive(i)
    clock.now += 6 * 60_000
    for (let i = 0; i < 12; i++) await arrive(i)
    const alarms = sentTo('server-logs').filter(({ components }) => components)
    expect(alarms).toHaveLength(1)
    await press('8', 'desk_door:pause', { id: 'x' }, ['r-Maintainer'])
    expect(calls.find(({ route }) => route.endsWith('/incident-actions'))!.body).toEqual({ invites_disabled_until: new Date(clock.now + HOUR).toISOString() })
  })
})

describe('the first answer to a post', () => {
  it.each([
    ['Bot cai com erro 4017', 'code 4017'], ['Module does not connect to Foundry', 'module'], ['QR code does not open', 'page'],
    ['Ouço tudo em dobro', 'twice'], ['How do I change the colors?', undefined], ['Microphone', undefined]
  ])('guesses "%s"', (title, name) => {
    expect(guess(title)?.name.en).toEqual(name ? expect.stringContaining(name) : undefined)
  })

  it('opens the advice only for who presses it', async () => {
    const { press } = await setUp()
    expect((await press('a', 'diagnose:open:discord:echo')).answer).toMatchObject({ type: 4, data: { flags: 64, embeds: [{ title: 'I hear everything twice' }] } })
  })
})
