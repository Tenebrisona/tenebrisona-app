import { GatewayDispatchEvents } from 'discord-api-types/v10'
import type { GatewayDispatchPayload } from 'discord-api-types/v10'
import { beforeEach, describe, expect, it } from 'vitest'
import { GuildDirectory } from './guild-directory.js'

const ME = '100'
const VIEW = 1n << 10n
const CONNECT = 1n << 20n
const SPEAK = 1n << 21n
const ADMINISTRATOR = 1n << 3n
const ALL = String(VIEW | CONNECT | SPEAK)

const channel = (id: string, change: object = {}) => ({ id, type: 2, name: `c${id}`, position: Number(id), permission_overwrites: [], ...change })
const overwrite = (id: string, type: 0 | 1, { allow = 0n, deny = 0n }) => ({ id, type, allow: String(allow), deny: String(deny) })
const guild = (change: object = {}) => ({
  id: '1', name: 'Miskatonic', owner_id: '999',
  roles: [{ id: '1', permissions: ALL }, { id: '50', permissions: '0' }],
  members: [{ user: { id: '7' }, roles: ['60'] }, { user: { id: ME }, roles: ['50'] }],
  channels: [channel('10')], ...change
})
let directory: GuildDirectory
const tell = (t: string, d: object) => directory.handle({ t, d } as unknown as GatewayDispatchPayload)
const create = (change?: object) => tell(GatewayDispatchEvents.GuildCreate, guild(change))
const canStream = () => directory.list()[0].channels[0]?.canStream

beforeEach(() => {
  directory = new GuildDirectory(ME)
})

it('lists the voice channels and the stages, in the order of Discord, and no other kind', () => {
  create({ channels: [channel('12', { position: 3 }), channel('11', { type: 0 }), channel('14', { type: 13, position: 1 }), channel('13', { position: 1 })] })
  expect(directory.list()).toEqual([{
    id: '1', name: 'Miskatonic',
    channels: [
      { id: '13', name: 'c13', isStage: false, canStream: true },
      { id: '14', name: 'c14', isStage: true, canStream: true },
      { id: '12', name: 'c12', isStage: false, canStream: true }
    ]
  }])
})

describe('the permissions of the bot', () => {
  it.each([
    ['nothing changed in the channel', [], true],
    ['everyone may not speak', [overwrite('1', 0, { deny: SPEAK })], false],
    ['everyone may not, and its role may', [overwrite('1', 0, { deny: SPEAK }), overwrite('50', 0, { allow: SPEAK })], true],
    ['its role may, and it may not', [overwrite('50', 0, { allow: CONNECT }), overwrite(ME, 1, { deny: CONNECT })], false],
    ['another role or member may not', [overwrite('60', 0, { deny: SPEAK }), overwrite('7', 1, { deny: CONNECT })], true]
  ])('%s', (_name, permission_overwrites, expected) => {
    create({ channels: [channel('10', { permission_overwrites })] })
    expect(canStream()).toBe(expected)
  })

  it('hides a channel that it does not see', () => {
    create({ channels: [channel('10', { permission_overwrites: [overwrite('1', 0, { deny: VIEW })] })] })
    expect(directory.list()[0].channels).toEqual([])
  })

  it('lets an administrator and the owner in anywhere', () => {
    const channels = [channel('10', { permission_overwrites: [overwrite('1', 0, { deny: VIEW | CONNECT | SPEAK })] })]
    create({ channels, roles: [{ id: '1', permissions: '0' }, { id: '50', permissions: String(ADMINISTRATOR) }] })
    expect(canStream()).toBe(true)
    create({ channels, owner_id: ME })
    expect(canStream()).toBe(true)
  })

  it('follows the roles and the member while it is connected', () => {
    create({ roles: [{ id: '1', permissions: String(VIEW) }, { id: '50', permissions: '0' }] })
    expect(canStream()).toBe(false)
    expect(tell(GatewayDispatchEvents.GuildRoleUpdate, { guild_id: '1', role: { id: '50', permissions: ALL } })).toBe(true)
    expect(canStream()).toBe(true)
    expect(tell(GatewayDispatchEvents.GuildMemberUpdate, { guild_id: '1', user: { id: '7' }, roles: [] })).toBe(false)
    tell(GatewayDispatchEvents.GuildMemberUpdate, { guild_id: '1', user: { id: ME }, roles: [] })
    expect(canStream()).toBe(false)
  })
})

it('follows channels that come, change and go', () => {
  create()
  tell(GatewayDispatchEvents.ChannelCreate, { guild_id: '1', ...channel('20') })
  tell(GatewayDispatchEvents.ChannelUpdate, { guild_id: '1', ...channel('10', { name: 'Mesa' }) })
  expect(directory.list()[0].channels.map(({ name }) => name)).toEqual(['Mesa', 'c20'])
  tell(GatewayDispatchEvents.ChannelDelete, { guild_id: '1', ...channel('10') })
  expect(directory.list()[0].channels.map(({ name }) => name)).toEqual(['c20'])
  expect(tell(GatewayDispatchEvents.ChannelCreate, { guild_id: '2', ...channel('30') })).toBe(false)
})

it('keeps a server during an outage, and forgets the one that the bot left', () => {
  create()
  expect(tell(GatewayDispatchEvents.GuildDelete, { id: '1', unavailable: true })).toBe(false)
  expect(directory.list()).toHaveLength(1)
  expect(tell(GatewayDispatchEvents.GuildDelete, { id: '1' })).toBe(true)
  expect(directory.list()).toEqual([])
})
