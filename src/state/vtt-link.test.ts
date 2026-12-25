import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { createVttLink, publishSession } from './vtt-link'
import { useInvestigatorsStore } from './investigators.store'
import { useMythosStore } from './mythos.store'
import { useScenesStore } from './scenes.store'
import { useVttStore } from './vtt.store'
import { strangersOf } from './vtt-rules'
import { createMind, statusOf } from './sanity-rules'
import type { Investigator, Scene } from '../shared/types/investigation.types'

const person = (id: number, character_name: string, external_id: string | null = null): Investigator => {
  const mind = createMind(60)
  return { id, investigation_id: 1, player_name: 'J', character_name, sanity: 60, status: statusOf(mind, false), mind, external_id, in_session: 1 }
}
const group = () => useInvestigatorsStore.getState()
const mindOf = (id: number) => group().investigators.find((i) => i.id === id)!.mind
const playScene = vi.fn<(scene: Scene) => void>()
const stopAll = vi.fn()
let followsCombat = false
const send = createVttLink({ playScene, stopAll, followsCombat: () => followsCombat, random: () => 0.35 })

beforeEach(() => {
  vi.stubGlobal('window', { api: { updateInvestigator: vi.fn(async () => {}) } })
  useInvestigatorsStore.setState(useInvestigatorsStore.getInitialState(), true)
  useMythosStore.setState(useMythosStore.getInitialState(), true)
  useVttStore.setState(useVttStore.getInitialState(), true)
  group().setInvestigators([person(1, 'Zoé  Ávila'), person(2, 'Harvey', 'a2')])
  followsCombat = false
  playScene.mockClear()
})
afterEach(() => vi.unstubAllGlobals())

describe('who an event is about', () => {
  it('finds a name without accents or case, remembers the actor, and follows it after a new name', () => {
    send({ type: 'sanity.loss', externalId: 'a1', characterName: 'zoe avila', points: 2 })
    expect(mindOf(1).sanity).toBe(58)
    send({ type: 'sanity.loss', externalId: 'a1', characterName: 'Zoé, a Vidente', points: 1 })
    expect(mindOf(1).sanity).toBe(57)
  })

  it('does not guess: two with one name, somebody else’s actor, or nobody', () => {
    group().setInvestigators([person(1, 'Ana'), person(2, 'ANA'), person(3, 'Rui', 'a3')])
    const before = group().investigators
    send({ type: 'sanity.loss', characterName: 'ana', points: 2 })
    send({ type: 'sanity.loss', externalId: 'other', characterName: 'Rui', points: 2 })
    send({ type: 'sanity.loss', externalId: 'other', points: 2 })
    expect(group().investigators).toBe(before)
  })

  it('pairs the whole party without changing anybody', () => {
    send({ type: 'party.sync', members: [{ externalId: 'a1', characterName: 'Zoe Avila' }, { externalId: 'a9', characterName: 'Nobody' }] })
    expect(group().investigators.map((i) => i.external_id)).toEqual(['a1', 'a2'])
    expect(group().losses).toEqual([])
  })
})

it('keeps who is not in the investigation for the Keeper to import, with the Sanity of now, and creates nobody', () => {
  const stranger = { externalId: 'a9', characterName: 'Nobody', sanity: 60, mythos: 3 }
  send({ type: 'party.sync', members: [{ externalId: 'a1', characterName: 'Zoe Avila', sanity: 60 }, stranger] })
  const strangers = () => strangersOf(useVttStore.getState().party, group().investigators)
  expect(group().investigators).toHaveLength(2)
  expect(strangers()).toEqual([stranger])
  send({ type: 'sanity.loss', externalId: 'a9', points: 5 })
  send({ type: 'sanity.gain', externalId: 'a9', points: 1 })
  expect(strangers()).toEqual([{ ...stranger, sanity: 56 }])
  group().linkExternal(2, 'a9')
  expect(strangers()).toEqual([])
})

it('pairs again who was made again in the tabletop, but never takes the actor of somebody else', () => {
  group().setInvestigators([person(1, 'Ana', 'old'), person(2, 'Rui', 'a2')])
  send({ type: 'party.sync', members: [{ externalId: 'new', characterName: 'Ana' }, { externalId: 'copy', characterName: 'Rui' }, { externalId: 'a2', characterName: 'Rui' }] })
  expect(group().investigators.map((i) => i.external_id)).toEqual(['new', 'a2'])
})

describe('the rules of the game', () => {
  it('takes a loss through the same history as a click, so that Ctrl+Z gives it back with its insanity', () => {
    send({ type: 'sanity.loss', externalId: 'a2', points: 5 })
    expect(mindOf(2).phase).toEqual({ name: 'int_check' })
    send({ type: 'sanity.int_check', externalId: 'a2', passed: true })
    expect(mindOf(2).phase).toEqual({ name: 'bout_due', insanity: { type: 'temporary', hours: 4 } })
    send({ type: 'sanity.bout', externalId: 'a2' })
    expect(mindOf(2).phase).toMatchObject({ name: 'bout', bout: { kind: 'paranoia', rounds: 4 } })
    group().undoLastLoss()
    expect(mindOf(2)).toEqual(createMind(60))
    expect(group().lastUndone).toMatchObject({ from: 55, to: 60 })
  })

  it('ends a bout, gives points back, and ignores a bout that the rules do not allow', () => {
    send({ type: 'sanity.bout', externalId: 'a2', kind: 'mania', rounds: 1 })
    expect(mindOf(2).phase).toEqual({ name: 'sane' })
    send({ type: 'sanity.loss', externalId: 'a2', points: 12 })
    send({ type: 'sanity.bout', externalId: 'a2', kind: 'mania', rounds: 1 })
    send({ type: 'sanity.bout_end', externalId: 'a2' })
    expect(mindOf(2).phase).toEqual({ name: 'latent', insanity: { type: 'indefinite' } })
    send({ type: 'sanity.gain', externalId: 'a2', points: 2 })
    expect(mindOf(2).sanity).toBe(50)
  })

  it('moves the tension', () => {
    const tension = () => useMythosStore.getState()
    send({ type: 'mythos.level', level: 3 })
    send({ type: 'roll.push_start' })
    expect(tension()).toMatchObject({ level: 3, isPushing: true })
    send({ type: 'roll.push_end', result: 'fail' })
    expect(tension()).toMatchObject({ isPushing: false, lastPush: 'fail' })
    send({ type: 'mythos.vacuum', active: true })
    expect(tension().isVacuum).toBe(true)
    send({ type: 'mythos.vacuum', active: false })
    expect(tension().isVacuum).toBe(false)
  })
})

describe('a combat', () => {
  const level = () => useMythosStore.getState().level

  it('changes nothing until the Keeper allows it', () => {
    send({ type: 'combat.start' })
    expect(level()).toBe(1)
  })

  it('raises the Meter, and gives the level back unless the Keeper chose another', () => {
    followsCombat = true
    send({ type: 'combat.start' })
    expect(level()).toBe(2)
    send({ type: 'combat.end' })
    expect(level()).toBe(1)
    send({ type: 'combat.start' })
    send({ type: 'mythos.level', level: 3 })
    send({ type: 'combat.end' })
    expect(level()).toBe(3)
    send({ type: 'combat.start' })
    send({ type: 'combat.end' })
    expect(level()).toBe(3)
  })
})

it('respects the silence of the Keeper, and gives the level back after the session screen closed and opened', () => {
  followsCombat = true
  send({ type: 'mythos.vacuum', active: true })
  send({ type: 'combat.start' })
  expect(useMythosStore.getState()).toMatchObject({ level: 1, isVacuum: true })
  send({ type: 'mythos.vacuum', active: false })
  send({ type: 'combat.start' })
  createVttLink({ playScene, stopAll, followsCombat: () => true })({ type: 'combat.end' })
  expect(useMythosStore.getState().level).toBe(1)
})

it('plays a scene by its id or by its name, and stops everything', () => {
  const scene = { id: 4, investigation_id: 1, name: 'O Porão', notes: '', show_in_live: 1 as const, position: 0, kind: 'sequential' as const, steps: [] }
  useScenesStore.setState({ scenes: [scene] })
  send({ type: 'scene.play', nameOrId: 4 })
  send({ type: 'scene.play', nameOrId: 'o porao' })
  send({ type: 'scene.play', nameOrId: 5 })
  expect(playScene.mock.calls).toEqual([[scene], [scene]])
  send({ type: 'audio.stop_all' })
  expect(stopAll).toHaveBeenCalledOnce()
})

describe('publishSession', () => {
  it('sends the state at once, once for each change, and null at the end', async () => {
    const publish = vi.fn(async () => {})
    const stop = publishSession(publish)
    await Promise.resolve()
    expect(publish.mock.lastCall).toEqual([{
      investigators: [
        { id: 1, externalId: null, characterName: 'Zoé  Ávila', sanity: 60, maxSanity: 99, isDead: false, phase: 'sane' },
        { id: 2, externalId: 'a2', characterName: 'Harvey', sanity: 60, maxSanity: 99, isDead: false, phase: 'sane' }
      ],
      groupSanity: 60, groupThreshold: 'normal', mythosLevel: 1, isVacuum: false, isPushing: false
    }])
    send({ type: 'sanity.loss', externalId: 'a2', points: 5 })
    send({ type: 'mythos.level', level: 2 })
    await Promise.resolve()
    expect(publish).toHaveBeenCalledTimes(2)
    expect(publish.mock.lastCall).toMatchObject([{ groupSanity: 58, mythosLevel: 2 }])
    send({ type: 'mythos.level', level: 1 })
    stop()
    await Promise.resolve()
    expect(publish).toHaveBeenCalledTimes(3)
    expect(publish).toHaveBeenLastCalledWith(null)
  })
})
