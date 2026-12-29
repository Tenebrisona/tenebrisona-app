import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { createVttBridge } from '../../../electron/services/vtt-bridge.service.ts'
import { parseVttEvent } from '../../../electron/main/ipc/vtt-event.ts'

const SNAPSHOT = {
  investigators: [], groupSanity: null, groupThreshold: 'normal', mythosLevel: 1, isVacuum: false, isPushing: false,
  chase: { isActive: false, role: 'flee', style: 'foot', distance: 3, round: 0 },
  scenes: [{ id: 1, name: 'Porão', kind: 'continuous' }],
  investigation: { id: 7, title: 'Corbitt' }, isLive: true, isPaused: false, playlists: [], loops: [], effects: [],
  submix: { dialogueMode: false, musicMuted: false, ambienceMuted: false, sfxMuted: false }
}
/** As in Foundry: several listeners for one name, each with its number. */
const listeners = new Map()
let lastHook = 0
const hooks = {
  on: (name, listener) => {
    listeners.set(++lastHook, { name, listener })
    return lastHook
  },
  off: (name, id) => void listeners.delete(id),
  count: (name) => [...listeners.values()].filter((hook) => hook.name === name).length,
  get: (name) => (...args) => [...listeners.values()].filter((hook) => hook.name === name).forEach(({ listener }) => listener(...args))
}
const events = []
const settings = new Map()
const notices = []
const keys = new Map()
const menus = new Map()
const packets = []
let bridge
let harvey

/** The least of Foundry VTT that the module touches, and the real bridge on the other side. */
beforeEach(async () => {
  vi.resetModules()
  for (const list of [events, notices, packets]) list.length = 0
  listeners.clear()
  settings.clear()
  bridge = createVttBridge({ parseEvent: parseVttEvent, onEvent: (event) => events.push(event), onStatus: () => {} })
  const { port } = await bridge.start(0, 'token')
  bridge.publish(SNAPSHOT)
  harvey = { uuid: 'Actor.h', name: 'Harvey', type: 'character', isToken: false, hasPlayerOwner: true, system: { attribs: { san: { value: 60 } } }, testUserPermission: (user) => user.id === 'ana' }
  const user = { id: 'gm', isGM: true, active: true }
  vi.stubGlobal('Hooks', { on: hooks.on, once: hooks.on, off: hooks.off, callAll: () => {} })
  vi.stubGlobal('document', { addEventListener: () => {}, querySelector: () => null })
  vi.stubGlobal('foundry', { applications: { api: { ApplicationV2: class {} } } })
  vi.stubGlobal('fromUuidSync', (uuid) => (uuid === 'Actor.h' ? harvey : null))
  vi.stubGlobal('ui', { notifications: { info: (text) => notices.push(text), warn: (text) => notices.push(text), error: (text) => notices.push(text) } })
  vi.stubGlobal('CONFIG', { queries: {}, TextEditor: { enrichers: [] } })
  vi.stubGlobal('game', {
    socket: { on: () => {}, emit: () => {} },
    user, users: Object.assign([user, { id: 'ana', name: 'Ana', isGM: false, active: true, query: async (name, packet) => void packets.push([name, packet]) }], { activeGM: user, get: (id) => ({ gm: user, ana: { id: 'ana', isGM: false } })[id] }), system: { id: 'CoC7', version: '9.2' }, version: '13.350', actors: [harvey], items: [], combats: [], paused: false,
    modules: new Map([['tenebrisona-vtt', { version: '1.2.0' }]]),
    i18n: { localize: (key) => key },
    keybindings: { register: (_module, action, options) => keys.set(action, options) },
    settings: {
      registerMenu: (_module, key, options) => menus.set(key, options),
      register: (_module, key, { default: value }) => settings.set(key, { enabled: true, token: 'token', port }[key] ?? value),
      get: (_module, key) => settings.get(key)
    }
  })
  await import('./main.mjs')
  hooks.get('init')()
  hooks.get('ready')()
  await vi.waitFor(() => expect(events).toHaveLength(2))
})
afterEach(async () => {
  await bridge.stop()
  await vi.waitFor(() => expect(notices).toContain('TENEBRISONA.Status.disconnected'))
  vi.unstubAllGlobals()
})

it('talks to the real bridge: the party, the automatic events, the whispers and the macros', async () => {
  expect(events).toEqual([{ type: 'party.sync', members: [{ externalId: 'Actor.h', characterName: 'Harvey', sanity: 60, playerName: 'Ana' }] }, { type: 'combat.end' }])
  expect(notices).toEqual(['TENEBRISONA.Status.connected'])
  expect(bridge.status().clients).toEqual(['Foundry VTT 13.350 (CoC7 9.2) · v1.2.0'])
  expect(game.tenebrisona.state).toEqual(SNAPSHOT)

  harvey.system.attribs.san.value = 54
  hooks.get('updateActor')(harvey, { system: { attribs: { san: { value: 54 } } } })
  hooks.get('updateActor')(harvey, { system: { attribs: { san: { value: 54 } } } })
  hooks.get('updateCombat')({ id: 'c', round: 1 })
  hooks.get('deleteCombat')({ id: 'c', round: 1 })
  await vi.waitFor(() => expect(events).toHaveLength(5))
  expect(events.slice(2)).toEqual([
    { type: 'sanity.loss', externalId: 'Actor.h', characterName: 'Harvey', points: 6 }, { type: 'combat.start' }, { type: 'combat.end' }
  ])

  // A sound for one player, and the answers back
  const investigator = { id: 1, externalId: 'Actor.h', characterName: 'Harvey', sanity: 60, maxSanity: 99, isDead: false, phase: 'sane' }
  bridge.publish({ ...SNAPSHOT, investigators: [investigator] })
  const answer = (message, extra) => CONFIG.queries['tenebrisona-vtt.whisper']({ from: 'ana', to: 'gm', ...message, ...extra })
  expect(packets.at(-1)).toEqual(['tenebrisona-vtt.whisper', { type: 'hello', from: 'gm', to: 'ana' }])
  answer({ type: 'ready' }, { from: 'nobody' })
  answer({ type: 'ready' }, { to: 'other' })
  answer({ type: 'ready' })
  await vi.waitFor(() => expect(bridge.whispers.listeners()).toEqual([{ investigatorId: 1, isPlaying: false }]))
  const receipt = bridge.whispers.send(1, { kind: 'bout', bout: 'mania', seconds: 6 })
  await vi.waitFor(() => expect(packets.at(-1)[1]).toMatchObject({ type: 'cue', to: 'ana', externalId: 'Actor.h', code: 'b10', seconds: 6 }))
  answer({ type: 'ack', id: packets.at(-1)[1].id })
  expect((await receipt).cueId).toBe(packets.at(-1)[1].id)

  bridge.publish(SNAPSHOT)
  events.length = 0
  const t = game.tenebrisona
  await t.loseSanity(harvey, 2)
  await t.gainSanity('Harvey', 1)
  await t.intCheck('Harvey', true)
  await t.bout('Harvey', { kind: 'paranoia', rounds: 3 })
  await t.bout('Harvey')
  await t.endBout('Harvey')
  await t.startPush()
  await t.endPush('fail')
  await t.endPush()
  await t.setMythosLevel(2)
  await t.setVacuum(true)
  await t.playScene('Porão')
  await t.stopAll()
  expect(events.map(({ type }) => type)).toEqual([
    'sanity.loss', 'sanity.gain', 'sanity.int_check', 'sanity.bout', 'sanity.bout', 'sanity.bout_end',
    'roll.push_start', 'roll.push_end', 'roll.push_end', 'mythos.level', 'mythos.vacuum', 'scene.play', 'audio.stop_all'
  ])
  await expect(t.setMythosLevel(9)).rejects.toThrow('level must be a number')

  events.length = 0
  await t.chase.start({ role: 'pursue', style: 'vehicle', distance: 4 })
  await t.chase.start()
  await t.chase.setDistance(2)
  await t.chase.moveDistance(-1)
  await t.chase.obstacle('failed', { movesDistance: true })
  await t.chase.obstacle('cleared')
  await t.chase.end('escaped')
  expect(events).toEqual([
    { type: 'chase.start', role: 'pursue', style: 'vehicle', distance: 4 }, { type: 'chase.start' },
    { type: 'chase.distance', distance: 2 }, { type: 'chase.distance', delta: -1 },
    { type: 'chase.obstacle', result: 'failed', movesDistance: true }, { type: 'chase.obstacle', result: 'cleared' },
    { type: 'chase.end', outcome: 'escaped' }
  ])
  await expect(t.chase.moveDistance(2)).rejects.toThrow('delta must be -1 or 1')
  await expect(t.chase.end()).rejects.toThrow('outcome must be one of')

  bridge.publish(null)
  await vi.waitFor(() => expect(t.state).toBeNull())
  await expect(t.stopAll()).rejects.toThrow('no_session')
})

const who = { externalId: 'Actor.h', characterName: 'Harvey' }
const arrive = async (...expected) => {
  await vi.waitFor(() => expect(events.length).toBeGreaterThanOrEqual(2 + expected.length))
  expect(events.slice(2)).toEqual(expected)
}

it('takes a query while the page still loads, and refuses who speaks for another', async () => {
  const query = CONFIG.queries['tenebrisona-vtt.whisper']
  const { user } = game
  game.user = null
  expect(() => query({ type: 'ready', from: 'ana', to: 'gm' })).not.toThrow()
  game.user = user
  bridge.publish({ ...SNAPSHOT, investigators: [{ id: 1, externalId: 'Actor.h', characterName: 'Harvey', sanity: 60, maxSanity: 99, isDead: false, phase: 'sane' }] })
  query({ type: 'ready', from: 'ana', to: 'gm' }, { user: { id: 'rui' } })
  await new Promise((resolve) => setTimeout(resolve, 100))
  expect(bridge.whispers.listeners()).toEqual([])
  query({ type: 'ready', from: 'ana', to: 'gm' }, { user: { id: 'ana' } })
  await vi.waitFor(() => expect(bridge.whispers.listeners()).toHaveLength(1))
})

it('hears the Mythos in the items of the sheet, and the conditions in the sheet', async () => {
  const mythos = { type: 'skill', name: 'Cthulhu Mythos', parent: harvey, flags: { CoC7: { cocidFlag: { id: 'i.skill.cthulhu-mythos' } } }, system: { value: 45 } }
  harvey.items = [mythos]
  harvey.system.attribs.san.value = 54
  hooks.get('createItem')(mythos)
  hooks.get('updateItem')({ type: 'skill', name: 'Ocultismo', parent: harvey })
  hooks.get('updateActor')(harvey, { system: { attribs: { san: { value: 54 } } } })
  harvey.items = [{}]
  hooks.get('deleteItem')(mythos)
  harvey.system.conditions = { dead: { value: true } }
  hooks.get('updateActor')(harvey, { system: { conditions: { dead: { value: true } } } })
  await arrive(
    { type: 'sanity.mythos', ...who, mythos: 45 }, { type: 'sanity.mythos', ...who, mythos: 0 }, { type: 'investigator.status', ...who, isDead: true }
  )
})

it('follows the Sanity card, and the chase unless the Keeper turned it off', async () => {
  const load = { as: 'CoC7SanCheckCard', actorUuid: 'Actor.h', intRolled: true, memoryRepressed: true }
  hooks.get('updateChatMessage')({ id: 'm', flags: { CoC7: { load } } }, { flags: { CoC7: { load: { intRolled: true } } } })
  const chase = {
    id: 'c', type: 'chase', parent: null,
    system: {
      started: true, participants: [{ uuid: 'a', docUuid: 'Actor.h', chaser: true }, { uuid: 'b', docUuid: 'Actor.x', chaser: false }],
      locations: { list: [{ participants: ['a'] }, { participants: ['b'] }] }
    }
  }
  hooks.get('updateItem')(chase)
  settings.set('autoChase', false)
  hooks.get('deleteItem')(chase)
  settings.set('autoChase', true)
  hooks.get('updateItem')(chase)
  hooks.get('deleteItem')(chase)
  const start = { type: 'chase.start', role: 'pursue', style: 'foot', distance: 1, auto: true }
  await arrive({ type: 'sanity.int_check', ...who, passed: false }, start, start, { type: 'chase.end', outcome: 'aborted', auto: true })
})

it('plays the scene of the map that was activated, and silences its playlist, now or when it starts', async () => {
  const stopAll = vi.fn(async () => {})
  const playlist = { id: 'p', playing: true, stopAll }
  const map = { flags: { 'tenebrisona-vtt': { sceneName: 'Porão', mythosLevel: '2', stopsPlaylist: true } }, playlist }
  hooks.get('updateScene')(map, { active: false })
  hooks.get('updateScene')(map, { name: 'x' })
  expect(stopAll).not.toHaveBeenCalled()
  hooks.get('updateScene')(map, { active: true })
  expect(stopAll).toHaveBeenCalledOnce()
  playlist.playing = false
  hooks.get('updateScene')(map, { active: true })
  hooks.get('updatePlaylist')({ id: 'other', playing: true, stopAll })
  expect(stopAll).toHaveBeenCalledOnce()
  playlist.playing = true
  hooks.get('updatePlaylist')(playlist)
  expect(stopAll).toHaveBeenCalledTimes(2)
  expect(hooks.count('updatePlaylist')).toBe(0)
  const [level, scene] = [{ type: 'mythos.level', level: 2 }, { type: 'scene.play', nameOrId: 'Porão' }]
  await arrive(level, scene, level, scene)
})

it('registers in `init` what Foundry takes only then, and shows no setting of the bridge in the common list', () => {
  expect([...keys.keys()]).toEqual(['panel', 'dialogue', 'mythos1', 'mythos2', 'mythos3', 'vacuum', 'push', 'sting', 'stop'])
  expect(menus.get('config')).toMatchObject({ restricted: true, type: expect.any(Function) })
  expect(CONFIG.TextEditor.enrichers).toHaveLength(1)
  expect(settings.get('autoSanity')).toBe(true)
})

it('hears a token without a link as the investigator that it copies', async () => {
  const copy = { ...harvey, uuid: 'Scene.s.Token.t.Actor.h', name: 'Cópia', isToken: true, token: { baseActor: harvey }, system: { attribs: { san: { value: 60 } } } }
  hooks.get('updateActor')(copy, { name: 'x' })
  copy.system.attribs.san.value = 57
  hooks.get('updateActor')(copy, { system: { attribs: { san: { value: 57 } } } })
  await arrive({ type: 'sanity.loss', ...who, points: 3 })

  // A copy that comes to the map already hurt lost nothing now
  const late = { ...copy, uuid: 'Scene.s.Token.u.Actor.h', system: { attribs: { san: { value: 40 } } } }
  hooks.get('createToken')({ actorLink: false, actor: late })
  late.system.attribs.san.value = 38
  hooks.get('updateActor')(late, { system: { attribs: { san: { value: 38 } } } })
  await arrive({ type: 'sanity.loss', ...who, points: 3 }, { type: 'sanity.loss', ...who, points: 2 })

  const orphan = { ...copy, uuid: 'Scene.s.Token.o.Actor.x', name: 'Órfão', token: { baseActor: null } }
  hooks.get('updateActor')(orphan, {})
  hooks.get('updateActor')(orphan, {})
  expect(notices.filter((words) => words === 'TENEBRISONA.Status.looseToken')).toHaveLength(1)
  expect(events).toHaveLength(4)
})

it('starts the insanities that the Keeper marks in the sheet, and waits for the card that tells the bout', async () => {
  const mark = (conditions) => {
    harvey.system.conditions = conditions
    hooks.get('updateActor')(harvey, { system: { conditions } })
  }
  const on = { value: true }
  mark({ indefInsane: on })
  await arrive({ type: 'sanity.indefinite_start', ...who })
  events.length = 2
  mark({ indefInsane: on, tempoInsane: { ...on, realTime: true, duration: 4 } })
  const load = { as: 'CoC7SanCheckCard', actorUuid: 'Actor.h', boutOfMadnessResolved: true, boutRealTime: true, boutDuration: 4, boutResult: { name: '', description: 'Mania' } }
  hooks.get('updateChatMessage')({ id: 'm', flags: { CoC7: { load } } }, { flags: { CoC7: { load: { boutOfMadnessResolved: true } } } })
  await new Promise((resolve) => setTimeout(resolve, 1700))
  expect(events.slice(2).map(({ type }) => type)).toEqual(['sanity.bout'])
  mark({ indefInsane: on })
  mark({ indefInsane: on, tempoInsane: on })
  await vi.waitFor(() => expect(events.at(-1)).toEqual({ type: 'sanity.temporary_start', ...who }), { timeout: 3000 })
})

it('opens an investigation of the lobby, and sends a cue only when the session has what it names', async () => {
  const t = game.tenebrisona
  bridge.publishLobby({ activeInvestigation: null, investigations: [{ id: 7, title: 'Corbitt', type: 'oneshot' }] })
  await vi.waitFor(() => expect(t.lobby?.investigations).toHaveLength(1))
  bridge.publish(null)
  await vi.waitFor(() => expect(t.state).toBeNull())
  await t.openInvestigation(7)
  bridge.publish({ ...SNAPSHOT, effects: [{ id: 5, title: 'Grito', isPlaying: false }] })
  await vi.waitFor(() => expect(t.state).not.toBeNull())
  expect(await t.cue('effect:grito')).toBe(true)
  expect(await t.cue('effect:Sino')).toBe(false)
  await expect(t.cue('dance')).rejects.toThrow('unknown cue')
  expect(events.filter(({ type }) => type === 'investigation.open' || type === 'effect.fire')).toEqual([{ type: 'investigation.open', id: 7 }, { type: 'effect.fire', id: 5 }])
  expect(notices).toContain('TENEBRISONA.Cue.unknown')
})

it('imports the cast: the strangers come in, and the Sanity of the sheet wins', async () => {
  bridge.publish({ ...SNAPSHOT, investigators: [{ id: 1, externalId: 'Actor.h', characterName: 'Harvey', sanity: 48 }] })
  await vi.waitFor(() => expect(game.tenebrisona.state.investigators).toHaveLength(1))
  events.length = 0
  await game.tenebrisona.importParty()
  expect(events.map(({ type }) => type)).toEqual(['party.sync', 'investigator.sync', 'party.import_strangers'])
  expect(events[1]).toMatchObject({ ...who, sanity: 60 })

  // Paired only by the name, a moment ago; and then a copy on the map that knows another Sanity
  bridge.publish({ ...SNAPSHOT, investigators: [{ id: 1, externalId: null, characterName: 'HARVEY', sanity: 48 }] })
  await vi.waitFor(() => expect(game.tenebrisona.state.investigators[0].externalId).toBeNull())
  events.length = 0
  await game.tenebrisona.importParty()
  expect(events.map(({ type }) => type)).toContain('investigator.sync')
  harvey.id = 'h'
  const copy = { ...harvey, isToken: true, token: { baseActor: harvey }, system: { attribs: { san: { value: 52 } } } }
  game.scenes = [{ tokens: [{ actorLink: false, actorId: 'h', actor: copy }] }]
  events.length = 0
  await game.tenebrisona.importParty()
  expect(events.map(({ type }) => type)).toEqual(['party.sync', 'party.import_strangers'])
  expect(notices.at(-1)).toBe('TENEBRISONA.Config.divergent')
})

it('takes a sheet without an owner, without a Sanity and with another name, once the Keeper says who it is', async () => {
  harvey.hasPlayerOwner = false
  harvey.system.attribs.san.value = null
  harvey.setFlag = async (module, key, value) => {
    harvey.flags = { [module]: { [key]: value } }
    hooks.get('updateActor')(harvey, { flags: harvey.flags })
  }
  bridge.publish({ ...SNAPSHOT, investigators: [{ id: 4, externalId: null, characterName: 'Harvei', sanity: 76 }] })
  await vi.waitFor(() => expect(game.tenebrisona.state.investigators).toHaveLength(1))
  events.length = 0
  await game.tenebrisona.importParty()
  expect([events, notices.at(-1)]).toEqual([[], 'TENEBRISONA.Config.nobodyChosen'])

  await game.tenebrisona.importParty({ 'Actor.h': 'link:4' })
  // The mark itself is news for the party, and may come first
  expect(events.slice(-3)).toMatchObject([{ type: 'party.sync', members: [who] }, { type: 'investigator.link', id: 4, ...who }, { type: 'party.import_strangers' }])
  expect(notices.slice(-2)).toEqual(['TENEBRISONA.Config.imported', 'TENEBRISONA.Config.emptySheet'])
  events.length = 0
  harvey.system.attribs.san.value = 60
  hooks.get('updateActor')(harvey, { system: { attribs: { san: { value: 60 } } } })
  await vi.waitFor(() => expect(events).toEqual([{ type: 'investigator.sync', ...who, sanity: 60 }]))

  bridge.publish(null)
  await vi.waitFor(() => expect(game.tenebrisona.state).toBeNull())
  await game.tenebrisona.importParty()
  expect(notices.at(-1)).toBe('TENEBRISONA.Config.needsSession')
})

it('pauses with Foundry only when the Keeper asked for it', async () => {
  hooks.get('pauseGame')(true)
  settings.set('autoPause', true)
  hooks.get('pauseGame')(true)
  hooks.get('pauseGame')(false)
  await arrive({ type: 'session.pause', paused: true }, { type: 'session.pause', paused: false })
})

describe('the suspense of a pushed roll', () => {
  const push = (id) => {
    const roll = { rolled: true, baseDie: 2, unitDie: 1 }
    const flags = { CoC7: { load: { as: 'CoC7Check', dicePool: { threshold: 50, difficulty: 1, rolledDice: [roll, roll] } } } }
    hooks.get('updateChatMessage')({ id, flags }, { flags })
  }
  const types = () => events.slice(2).map(({ type }) => type)
  // The bridge is real, and answers between two steps of the clock
  const pass = async (ms) => {
    await vi.advanceTimersByTimeAsync(ms)
    vi.useRealTimers()
    await new Promise((resolve) => setTimeout(resolve, 60))
    return types()
  }
  const start = (id) => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] })
    push(id)
  }

  it('lasts 2.5 seconds without the 3D dice', async () => {
    start('a')
    expect(await pass(2499)).toEqual(['roll.push_start'])
    start('b')
    expect(await pass(2500)).toEqual(['roll.push_start', 'roll.push_start', 'roll.push_end'])
  })

  it('waits for the dice of the same message, never less than 2.5 seconds', async () => {
    game.modules.set('dice-so-nice', { active: true })
    start('a')
    await vi.advanceTimersByTimeAsync(4000)
    hooks.get('diceSoNiceRollComplete')('another')
    await vi.advanceTimersByTimeAsync(1000)
    expect(hooks.count('diceSoNiceRollComplete')).toBe(1)
    hooks.get('diceSoNiceRollComplete')('a')
    expect(await pass(0)).toEqual(['roll.push_start', 'roll.push_end'])
    expect(hooks.count('diceSoNiceRollComplete')).toBe(0)

    start('b')
    hooks.get('diceSoNiceRollComplete')('b')
    expect(await pass(2400)).toEqual(['roll.push_start', 'roll.push_end', 'roll.push_start'])
  })

  it('does not wait for dice that never fall', async () => {
    game.modules.set('dice-so-nice', { active: true })
    start('a')
    await vi.advanceTimersByTimeAsync(8400)
    expect(hooks.count('diceSoNiceRollComplete')).toBe(1)
    expect(await pass(100)).toEqual(['roll.push_start', 'roll.push_end'])
    expect(hooks.count('diceSoNiceRollComplete')).toBe(0)
  })
})
