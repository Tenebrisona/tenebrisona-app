import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { createVttLink, publishSession } from './vtt-link'
import { useChaseStore } from './chase.store'
import { useInvestigatorsStore } from './investigators.store'
import { useMythosStore } from './mythos.store'
import { useScenesStore } from './scenes.store'
import { useAudioStore } from './audio.store'
import { usePlaylistsStore } from './playlists.store'
import { useVolumeStore } from './volume.store'
import { useVttStore } from './vtt.store'
import { strangersOf } from './vtt-rules'
import { createMind, statusOf } from './sanity-rules'
import { toStage } from './vtt-stage'
import type { VttLinkOptions } from './vtt-link'
import type { Asset, Investigator, Playlist, Scene } from '../shared/types/investigation.types'

const person = (id: number, character_name: string, external_id: string | null = null): Investigator => {
  const mind = createMind(60)
  return { id, investigation_id: 1, player_name: 'J', character_name, sanity: 60, status: statusOf(mind, false), mind, external_id, in_session: 1, vital: 'well', held_rounds: 0 }
}
const group = () => useInvestigatorsStore.getState()
const mindOf = (id: number) => group().investigators.find((i) => i.id === id)!.mind
const playScene = vi.fn<(scene: Scene) => void>()
const stopAll = vi.fn()
const startChase = vi.fn<VttLinkOptions['startChase']>()
const endChase = vi.fn<VttLinkOptions['endChase']>()
const setPaused = vi.fn()
const stage = {
  stopScene: vi.fn(), strikeSting: vi.fn(), togglePlaylist: vi.fn(), nextTrack: vi.fn(), toggleLoop: vi.fn(), setLoopVolume: vi.fn(),
  fireEffect: vi.fn(), whisper: vi.fn(), importStrangers: vi.fn()
}
let followsCombat = false
let followsChase = true
const options = { ...stage, playScene, stopAll, startChase, endChase, setPaused, followsCombat: () => followsCombat, followsChase: () => followsChase }
const send = createVttLink({ ...options, random: () => 0.35 })

beforeEach(() => {
  vi.stubGlobal('window', { api: { updateInvestigator: vi.fn(async () => {}), updateSettings: vi.fn(async () => {}) } })
  useInvestigatorsStore.setState(useInvestigatorsStore.getInitialState(), true)
  useMythosStore.setState(useMythosStore.getInitialState(), true)
  useVttStore.setState(useVttStore.getInitialState(), true)
  useChaseStore.setState(useChaseStore.getInitialState(), true)
  useScenesStore.setState(useScenesStore.getInitialState(), true)
  group().setInvestigators([person(1, 'Zoé  Ávila'), person(2, 'Harvey', 'a2')])
  followsCombat = false
  followsChase = true
  playScene.mockClear()
  startChase.mockClear()
  Object.values(stage).forEach((mock) => mock.mockClear())
  useAudioStore.setState(useAudioStore.getInitialState(), true)
  usePlaylistsStore.setState(usePlaylistsStore.getInitialState(), true)
  useVolumeStore.setState(useVolumeStore.getInitialState(), true)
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

it('links who the Keeper chose, whatever the names are, and one character is one investigator', () => {
  send({ type: 'investigator.link', id: 1, externalId: 'a2', characterName: 'Another name' })
  expect(group().investigators.map((i) => i.external_id)).toEqual(['a2', null])
  send({ type: 'investigator.link', id: 99, externalId: 'a2', characterName: 'Nobody' })
  expect(group().investigators.map((i) => i.external_id)).toEqual(['a2', null])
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

  it('takes a bout from who was sane, with an insanity and the same Sanity, and again over another bout', () => {
    send({ type: 'sanity.bout', externalId: 'a2', kind: 'mania', rounds: 1 })
    expect(mindOf(2)).toMatchObject({ sanity: 60, dayLoss: 0, phase: { name: 'bout', insanity: { type: 'temporary', hours: 4 }, bout: { kind: 'mania', rounds: 1 } } })
    send({ type: 'sanity.bout', externalId: 'a2', kind: 'faint', rounds: 2 })
    expect(mindOf(2).phase).toMatchObject({ name: 'bout', bout: { kind: 'faint', rounds: 2 } })
    send({ type: 'sanity.temporary_end', externalId: 'a2' })
    expect(mindOf(2)).toEqual(createMind(60))
  })

  it('keeps, after Ctrl+Z, a bout that did not come from the loss', () => {
    send({ type: 'sanity.loss', externalId: 'a2', points: 2 })
    send({ type: 'sanity.bout', externalId: 'a2', kind: 'mania', rounds: 1 })
    group().undoLastLoss()
    expect(mindOf(2)).toMatchObject({ sanity: 60, phase: { name: 'bout', bout: { kind: 'mania', rounds: 1 } } })
  })

  it('takes a bout before the INT roll as a roll that passed, in one change', () => {
    send({ type: 'sanity.loss', externalId: 'a2', points: 5 })
    const phases: string[] = []
    const stop = useInvestigatorsStore.subscribe(() => phases.push(mindOf(2).phase.name))
    send({ type: 'sanity.bout', externalId: 'a2', kind: 'phobia', rounds: 3 })
    stop()
    expect(new Set(phases)).toEqual(new Set(['bout']))
    group().undoLastLoss()
    expect(mindOf(2)).toEqual(createMind(60))
  })

  it('follows the Mythos, the day, the cure and the death of the sheet', () => {
    send({ type: 'sanity.mythos', externalId: 'a2', mythos: 45 })
    expect(mindOf(2)).toMatchObject({ mythos: 45, sanity: 54 })
    expect(group().losses).toEqual([])
    send({ type: 'sanity.loss', externalId: 'a2', points: 4 })
    send({ type: 'sanity.day_end', externalId: 'a2' })
    expect(mindOf(2)).toMatchObject({ sanity: 50, dayStart: 50, dayLoss: 0 })
    send({ type: 'sanity.loss', externalId: 'a2', points: 12 })
    send({ type: 'sanity.indefinite_end', externalId: 'a2' })
    expect(mindOf(2)).toMatchObject({ dayLoss: 0, phase: { name: 'sane' } })

    const status = () => group().investigators.find((i) => i.id === 2)!.status
    send({ type: 'investigator.status', externalId: 'a2', isDead: true })
    expect(status()).toBe('dead')
    send({ type: 'sanity.loss', externalId: 'a2', points: 5 })
    expect(mindOf(2).sanity).toBe(38)
    send({ type: 'party.sync', members: [{ externalId: 'a2', characterName: 'Harvey', isDead: false }] })
    expect(status()).toBe('dead')
    send({ type: 'investigator.status', externalId: 'a2', isDead: false })
    expect(status()).toBe('alive')
    send({ type: 'party.sync', members: [{ externalId: 'a2', characterName: 'Harvey', isDead: true }] })
    expect(status()).toBe('dead')
  })

  it('ends a bout and gives points back', () => {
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
    send({ type: 'combat.start' })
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
  createVttLink(options)({ type: 'combat.end' })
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
  send({ type: 'session.pause', paused: true })
  expect(setPaused.mock.calls).toEqual([[true]])
})

describe('a chase', () => {
  const chase = () => useChaseStore.getState()

  it('starts and ends as the buttons do, with what came', () => {
    send({ type: 'chase.start', role: 'pursue', distance: 2 })
    send({ type: 'chase.start' })
    expect(startChase.mock.calls).toEqual([[{ role: 'pursue', distance: 2 }], [{}]])
    send({ type: 'chase.end', outcome: 'caught' })
    expect(endChase.mock.calls).toEqual([['caught']])
  })

  it('ignores the tracker of the tabletop when the Keeper turned it off, and never a macro', () => {
    followsChase = false
    send({ type: 'chase.start', style: 'vehicle', auto: true })
    expect(startChase).not.toHaveBeenCalled()
    send({ type: 'chase.start', style: 'vehicle' })
    expect(startChase.mock.calls).toEqual([[{ style: 'vehicle' }]])
  })

  it('moves by a step or to a place, and an obstacle moves it when it says so', () => {
    chase().dispatch({ type: 'chase_started', role: 'flee', distance: 3 })
    send({ type: 'chase.distance', delta: 1 })
    expect(chase().distance).toBe(4)
    send({ type: 'chase.distance', distance: 2 })
    expect(chase().distance).toBe(2)
    send({ type: 'chase.obstacle', result: 'failed' })
    expect(chase()).toMatchObject({ distance: 2, lastEvent: 'obstacle_failed', happenings: 1 })
    send({ type: 'chase.obstacle', result: 'failed', movesDistance: true })
    expect(chase()).toMatchObject({ distance: 1, happenings: 2 })
    // What did not come is the choice of the Keeper
    chase().dispatch({ type: 'obstacles_move_set', obstaclesMove: true })
    send({ type: 'chase.obstacle', result: 'cleared' })
    expect(chase()).toMatchObject({ distance: 2, lastEvent: 'obstacle_cleared' })
    send({ type: 'chase.obstacle', result: 'cleared', movesDistance: false })
    expect(chase().distance).toBe(2)
  })
})

describe('the day and the insanities of the sheet', () => {
  it('come when the table connects, and never take what only the app knows', () => {
    send({ type: 'sanity.loss', externalId: 'a2', points: 4 })
    send({ type: 'party.sync', members: [{ externalId: 'a2', characterName: 'Harvey', dayLoss: 0 }, { externalId: 'a1', characterName: 'Zoé Ávila', dayLoss: 11, isIndefinite: true }] })
    expect(mindOf(2)).toMatchObject({ sanity: 56, dayStart: 60, dayLoss: 4, phase: { name: 'sane' } })
    expect(mindOf(1)).toMatchObject({ sanity: 60, dayLoss: 11, phase: { name: 'latent', insanity: { type: 'indefinite' } } })
    expect(group().losses).toHaveLength(1)
  })

  it('give the Sanity of the sheet only when the Keeper asks, and leave with the loss that caused them', () => {
    send({ type: 'investigator.sync', externalId: 'a2', sanity: 41, dayLoss: 2 })
    expect(mindOf(2)).toMatchObject({ sanity: 41, dayStart: 43, dayLoss: 2 })
    send({ type: 'sanity.loss', externalId: 'a2', points: 7 })
    expect(mindOf(2).phase.name).toBe('bout_due')
    send({ type: 'sanity.indefinite_start', externalId: 'a2' })
    group().undoLastLoss()
    expect(mindOf(2)).toMatchObject({ sanity: 41, phase: { name: 'sane' } })
  })
})

describe('the stage', () => {
  const asset = (id: number, type: Asset['type'], is_native_only: 0 | 1 = 0) => ({ id, type, title: `s${id}`, volume: 1, is_native_only }) as Asset
  const [rain, scream] = [asset(5, 'ambience'), asset(6, 'sfx')]
  beforeEach(() => {
    useAudioStore.setState({ assets: [rain, scream, asset(7, 'sfx', 1)] })
    usePlaylistsStore.setState({ playlists: [{ id: 2, name: 'Tensão' } as Playlist] })
  })

  it('takes each command to the button that does it, and nothing that is not in the library', () => {
    send({ type: 'scene.stop' })
    send({ type: 'scene.stop', id: 4 })
    send({ type: 'scene.sting', assetId: 6 })
    send({ type: 'playlist.toggle', id: 2 })
    send({ type: 'playlist.toggle', id: 3 })
    send({ type: 'playlist.next' })
    for (const id of [5, 6, 9]) send({ type: 'loop.toggle', id })
    send({ type: 'loop.volume', id: 5, volume: 0.2 })
    for (const id of [5, 6, 7]) send({ type: 'effect.fire', id })
    send({ type: 'party.import_strangers' })
    send({ type: 'investigation.open', id: 1 })
    expect(Object.fromEntries(Object.entries(stage).map(([name, { mock }]) => [name, mock.calls]))).toEqual({
      stopScene: [[undefined], [4]], strikeSting: [[6]], togglePlaylist: [[2]], nextTrack: [[]], toggleLoop: [[rain]], setLoopVolume: [[rain, 0.2]], fireEffect: [[scream]],
      whisper: [], importStrangers: [[]]
    })
  })

  it('moves the mixer to a value, or to the other one', () => {
    const mixer = () => useVolumeStore.getState()
    send({ type: 'submix.dialogue' })
    send({ type: 'submix.dialogue', active: true })
    expect(mixer().dialogueMode).toBe(true)
    send({ type: 'submix.mute', channel: 'sfx' })
    send({ type: 'submix.mute', channel: 'sfx', muted: true })
    send({ type: 'submix.mute', channel: 'music', muted: false })
    expect(mixer().muted).toEqual({ music: false, ambience: false, sfx: true })
    send({ type: 'submix.volume', channel: 'master', volume: 0.5 })
    send({ type: 'submix.volume', channel: 'ambience', volume: 0.25 })
    expect(mixer()).toMatchObject({ master: 0.5, volumes: { ambience: 0.25 } })
  })

  it('whispers the bout of now, one that was asked for or a sound, and only to who is in the investigation', () => {
    const harvey = () => group().investigators.find(({ id }) => id === 2)
    send({ type: 'whisper.cue', externalId: 'a2', kind: 'bout' })
    expect(stage.whisper).toHaveBeenLastCalledWith(harvey(), { bout: 'paranoia' })
    send({ type: 'sanity.bout', externalId: 'a2', kind: 'faint', rounds: 1 })
    send({ type: 'whisper.cue', externalId: 'a2', kind: 'bout' })
    expect(stage.whisper).toHaveBeenLastCalledWith(harvey(), { bout: 'faint' })
    send({ type: 'whisper.cue', characterName: 'harvey', kind: 'bout', bout: 'mania' })
    send({ type: 'whisper.cue', externalId: 'a2', kind: 'asset', assetId: 6 })
    expect(stage.whisper).toHaveBeenLastCalledWith(harvey(), { asset: scream })
    send({ type: 'whisper.cue', externalId: 'a2', kind: 'asset', assetId: 99 })
    send({ type: 'whisper.cue', externalId: 'nobody', kind: 'bout' })
    expect(stage.whisper).toHaveBeenCalledTimes(4)
  })
})

describe('publishSession', () => {
  const read = () => toStage({
    investigation: { id: 1, title: 'A Casa' }, isLive: false, isPaused: false, assets: [], playlists: [], scenes: useScenesStore.getState().scenes,
    loadout: { loops: [], effects: [] }, playingIds: new Set(), playback: null, runningSceneId: null, atmosphereId: null, hasStings: false, volume: useVolumeStore.getState()
  })
  const table = { read, subscribe: (listener: () => void) => useScenesStore.subscribe(listener) }

  it('waits for the stage to settle, and not for the game', async () => {
    vi.useFakeTimers()
    const publish = vi.fn(async () => {})
    const stop = publishSession(publish, table)
    await vi.advanceTimersByTimeAsync(0)
    for (let i = 0; i < 20; i++) useScenesStore.setState({ scenes: [] })
    await vi.advanceTimersByTimeAsync(99)
    expect(publish).toHaveBeenCalledTimes(1)
    await vi.advanceTimersByTimeAsync(1)
    expect(publish).toHaveBeenCalledTimes(2)
    useScenesStore.setState({ scenes: [] })
    stop()
    await vi.advanceTimersByTimeAsync(500)
    expect(publish).toHaveBeenCalledTimes(3)
    expect(publish).toHaveBeenLastCalledWith(null)
    vi.useRealTimers()
  })

  it('sends the state at once, once for each change, and null at the end', async () => {
    const calm = {
      sanity: 60, maxSanity: 99, mythos: 0, dayStart: 60, dayLoss: 0, isDead: false, phase: 'sane', insanity: null, hasScar: false, bout: null, hasWhisperListener: false
    }
    const publish = vi.fn(async () => {})
    const stop = publishSession(publish, table)
    await Promise.resolve()
    expect(publish.mock.lastCall).toEqual([{
      investigators: [
        { id: 1, externalId: null, characterName: 'Zoé  Ávila', ...calm },
        { id: 2, externalId: 'a2', characterName: 'Harvey', ...calm }
      ],
      groupSanity: 60, groupThreshold: 'normal', mythosLevel: 1, isVacuum: false, isPushing: false,
      chase: { isActive: false, role: 'flee', style: 'foot', distance: 3, round: 0 },
      investigation: { id: 1, title: 'A Casa' }, isLive: false, isPaused: false, scenes: [], playlists: [], loops: [], effects: [],
      submix: { master: 1, music: 1, ambience: 1, sfx: 1, musicMuted: false, ambienceMuted: false, sfxMuted: false, dialogueMode: false }
    }])
    send({ type: 'sanity.loss', externalId: 'a2', points: 5 })
    send({ type: 'mythos.level', level: 2 })
    useChaseStore.getState().dispatch({ type: 'chase_started', style: 'cosmic' })
    await Promise.resolve()
    expect(publish).toHaveBeenCalledTimes(2)
    expect(publish.mock.lastCall).toMatchObject([{ groupSanity: 58, mythosLevel: 2, chase: { isActive: true, role: 'flee', style: 'cosmic', distance: 3, round: 1 } }])
    useScenesStore.setState({ scenes: [{ id: 4, investigation_id: 1, name: 'O Porão', notes: 'secret', show_in_live: 1, position: 0, kind: 'sequential', steps: [] }] })
    await vi.waitFor(() => expect(publish).toHaveBeenCalledTimes(3))
    expect(publish.mock.lastCall).toMatchObject([{ scenes: [{ id: 4, name: 'O Porão', kind: 'sequential' }] }])
    expect(JSON.stringify(publish.mock.lastCall)).not.toContain('secret')
    send({ type: 'mythos.level', level: 1 })
    stop()
    await Promise.resolve()
    expect(publish).toHaveBeenCalledTimes(4)
    expect(publish).toHaveBeenLastCalledWith(null)
  })
})
