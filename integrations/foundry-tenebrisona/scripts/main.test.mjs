import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { createVttBridge } from '../../../electron/services/vtt-bridge.service.ts'
import { parseVttEvent } from '../../../electron/main/ipc/vtt-event.ts'

const SNAPSHOT = {
  investigators: [], groupSanity: null, groupThreshold: 'normal', mythosLevel: 1, isVacuum: false, isPushing: false,
  chase: { isActive: false, role: 'flee', style: 'foot', distance: 3, round: 0 }
}
const hooks = new Map()
const events = []
const settings = new Map()
const notices = []
let bridge
let harvey

/** The least of Foundry VTT that the module touches, and the real bridge on the other side. */
beforeEach(async () => {
  bridge = createVttBridge({ parseEvent: parseVttEvent, onEvent: (event) => events.push(event), onStatus: () => {} })
  const { port } = await bridge.start(0, 'token')
  bridge.publish(SNAPSHOT)
  harvey = { uuid: 'Actor.h', name: 'Harvey', type: 'character', isToken: false, hasPlayerOwner: true, system: { attribs: { san: { value: 60 } } } }
  const user = { id: 'gm', isGM: true, active: true }
  const add = (name, listener) => hooks.set(name, listener)
  vi.stubGlobal('Hooks', { on: add, once: add, callAll: () => {} })
  vi.stubGlobal('ui', { notifications: { info: (text) => notices.push(text), warn: (text) => notices.push(text), error: (text) => notices.push(text) } })
  vi.stubGlobal('game', {
    user, users: { activeGM: user }, system: { id: 'CoC7' }, version: '13', actors: [harvey], combats: [], modules: new Map(),
    i18n: { localize: (key) => key },
    settings: {
      register: (_module, key, { default: value }) => settings.set(key, { enabled: true, token: 'token', port }[key] ?? value),
      get: (_module, key) => settings.get(key)
    }
  })
  await import('./main.mjs')
  hooks.get('ready')()
  await vi.waitFor(() => expect(events).toHaveLength(2))
})
afterEach(async () => {
  await bridge.stop()
  await vi.waitFor(() => expect(notices).toContain('TENEBRISONA.Status.disconnected'))
  vi.unstubAllGlobals()
})

it('talks to the real bridge: the party, the automatic events and the macros', async () => {
  expect(events).toEqual([{ type: 'party.sync', members: [{ externalId: 'Actor.h', characterName: 'Harvey' }] }, { type: 'combat.end' }])
  expect(notices).toEqual(['TENEBRISONA.Status.connected'])
  expect(bridge.status().clients).toEqual(['Foundry VTT 13 (CoC7)'])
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
