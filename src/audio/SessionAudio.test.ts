import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { loadAudio, unloadAudio } from './testing/load-audio'
import type { LoadedAudio } from './testing/load-audio'
import type { SessionSoundState } from './SessionAudio'
import type { BusName } from './AudioEngine'
import { FakeSource } from './testing/fake-audio-context'
import type { FakeGain, FakeParam } from './testing/fake-audio-context'
import type { SanityLoss } from '../state/loss-history'
import { NO_CHASE } from '../state/chase-rules'
import type { ChaseState } from '../state/chase-rules'
import { createMind } from '../state/sanity-rules'
import type { ContinuousScene } from '../shared/types/investigation.types'
import type { Mind } from '../shared/types/sanity.types'

const BUSES: BusName[] = ['ambientBus', 'sfxBus', 'voiceBus', 'madnessBus']
const CALM: SessionSoundState = {
  threshold: 'normal', isScarred: false, bouts: new Map(), silentBouts: new Set(), level: 1, isVacuum: false, isPushing: false, lastPush: null
}
const CHASE: ChaseState = { ...NO_CHASE, isActive: true, distance: 1, round: 1 }
const bouts = (...ids: number[]): SessionSoundState['bouts'] =>
  new Map(ids.map((id) => [id, { kind: 'paranoia', rounds: 5 }]))

let audio: LoadedAudio
let session: typeof import('./SessionAudio').SessionAudio
beforeEach(async () => {
  audio = await loadAudio()
  session = (await import('./SessionAudio')).SessionAudio
})
afterEach(unloadAudio)

const heard = (bus: BusName) => audio.playingOn(bus).length
function expectClean(): void {
  for (const bus of BUSES) {
    expect(audio.level(bus), bus).toBeCloseTo(1)
    expect(audio.playingOn(bus), bus).toEqual([])
  }
  expect(audio.cutoff('ambientBus')).toBe(20000)
  expect(audio.cutoff('sfxBus')).toBe(20000)
}

describe('leaving the session', () => {
  it.each<[string, Partial<SessionSoundState>]>([
    ['a calm table', {}],
    ['the abyss, with a scar', { threshold: 'abyss', isScarred: true }],
    ['skips and whispers', { threshold: 'broken' }],
    ['the encounter', { level: 3 }],
    ['the vacuum', { level: 3, isVacuum: true }],
    ['a pushed roll', { isPushing: true }],
    ['two bouts', { bouts: bouts(1, 2) }],
    ['a decision to make', { undecided: new Set([1]) }],
    ['a chase within reach', { chase: CHASE }],
    ['a stumble in a chase', { chase: { ...CHASE, lastEvent: 'obstacle_failed', happenings: 1 } }],
    ['everything at once', { chase: CHASE, threshold: 'broken', isScarred: true, level: 3, isPushing: true, bouts: bouts(1), undecided: new Set([2]) }]
  ])('leaves no effect and no source from %s', (_name, state) => {
    session.enter(CALM)
    session.apply({ ...CALM, ...state })
    audio.advance(4)
    session.leave()
    audio.advance(4)
    expectClean()
    // Nothing scheduled comes back later
    audio.advance(80)
    expectClean()
  })

  it('does not wait for the slow recovery nor for the echo of the Mythos', () => {
    session.enter({ ...CALM, threshold: 'abyss', level: 3 })
    audio.advance(3)
    session.apply(CALM)
    audio.advance(2)
    expect(audio.cutoff('ambientBus')).toBeLessThan(20000)
    expect(heard('sfxBus')).toBeGreaterThan(0)
    session.leave()
    audio.advance(4)
    expectClean()
  })

  it('stops the skips of the broken music', () => {
    const quietest = (seconds: number) => {
      let level = 1
      for (let i = 0; i < seconds / 0.025; i++) {
        audio.advance(0.025)
        level = Math.min(level, audio.level('ambientBus'))
      }
      return level
    }
    session.enter({ ...CALM, threshold: 'broken' })
    expect(quietest(3)).toBeLessThan(0.1)
    // In the middle of a skip, with the next one maybe scheduled
    for (let i = 0; i < 400 && audio.level('ambientBus') > 0.1; i++) audio.advance(0.025)
    expect(audio.level('ambientBus')).toBeLessThan(0.1)
    session.leave()
    audio.advance(0.05)
    expect(quietest(10)).toBeGreaterThan(0.99)
  })

  it('ignores the state of the game until it is entered again', () => {
    const state: SessionSoundState = { ...CALM, threshold: 'abyss', level: 3, isVacuum: true, bouts: bouts(1) }
    session.enter(CALM)
    session.leave()
    session.apply(state)
    audio.advance(4)
    expectClean()

    session.enter({ ...state, isVacuum: false })
    audio.advance(4)
    expect(audio.cutoff('ambientBus')).toBe(200)
    expect(heard('sfxBus')).toBeGreaterThan(0)
  })

  it('can be entered again before the last sounds are gone', () => {
    session.enter({ ...CALM, level: 2 })
    audio.advance(3)
    session.leave()
    audio.advance(0.2)
    session.enter({ ...CALM, level: 2 })
    audio.advance(10)
    expect(heard('sfxBus')).toBeGreaterThan(0)
  })
})

describe('bouts', () => {
  const PARANOIA = 0.12

  it('go on when the screen opens in the middle of one, without the opening blow', () => {
    session.enter({ ...CALM, bouts: bouts(1) })
    audio.advance(1)
    expect(heard('madnessBus')).toBe(0)
    expect(audio.level('ambientBus')).toBeCloseTo(PARANOIA)
    let strikes = 0
    for (let i = 0; i < 46; i++) {
      audio.advance(1)
      if (heard('madnessBus') > 0) strikes++
    }
    expect(strikes).toBeGreaterThan(0)
    session.apply(CALM)
    audio.advance(4)
    expectClean()
  })

  it('start over when the tabletop puts another in the place of the first', () => {
    session.enter(CALM)
    session.apply({ ...CALM, bouts: bouts(1) })
    audio.advance(10)
    expect(heard('madnessBus')).toBe(0)
    const [[id, bout]] = bouts(1)
    session.apply({ ...CALM, bouts: new Map([[id, { ...bout, kind: bout.kind === 'violence' ? 'paranoia' : 'violence' }]]) })
    audio.advance(1)
    expect(heard('madnessBus')).toBeGreaterThan(0)
  })

  it('start and end with the bout, and nothing else that changes starts one over', () => {
    session.enter(CALM)
    session.apply({ ...CALM, bouts: bouts(1) })
    audio.advance(1)
    expect(heard('madnessBus')).toBeGreaterThan(0)
    audio.advance(9)
    expect(heard('madnessBus')).toBe(0)
    session.apply({ ...CALM, bouts: bouts(1), level: 2 })
    audio.advance(0.5)
    expect(heard('madnessBus')).toBe(0)
    expect(audio.level('ambientBus')).toBeCloseTo(PARANOIA)
    session.apply(CALM)
    audio.advance(4)
    expectClean()
  })

  it('are silent for the dead, and go on if they come back', () => {
    session.enter(CALM)
    session.apply({ ...CALM, bouts: bouts(1) })
    audio.advance(2)
    session.apply({ ...CALM, silentBouts: new Set([1]) })
    audio.advance(4)
    expectClean()
    audio.advance(60)
    expectClean()
    session.apply({ ...CALM, bouts: bouts(1) })
    audio.advance(1)
    expect(heard('madnessBus')).toBe(0)
    expect(audio.level('ambientBus')).toBeCloseTo(PARANOIA)
  })

  it('go away at once with the loss that brought them', () => {
    session.enter(CALM)
    session.apply({ ...CALM, bouts: bouts(1) })
    audio.advance(2)
    session.apply(CALM, { isUndo: true })
    audio.advance(0.05)
    expect(heard('madnessBus')).toBe(0)
    expect(audio.level('ambientBus')).toBe(1)
  })
})

describe('a loss of Sanity', () => {
  const lose = (mind: Mind, amount: number): SanityLoss =>
    ({ investigatorId: 1, at: '', from: mind.sanity, to: mind.sanity - amount, before: mind, later: [] })
  const minor = lose(createMind(80), 2)
  const major = lose(createMind(80), 10)
  const tense = (...losses: SanityLoss[]): SessionSoundState => ({ ...CALM, losses, undecided: new Set([1]) })
  /** How deep the music trembles. */
  const tremor = () => {
    const isTremor = (node: unknown): node is FakeSource & { frequency: FakeParam } =>
      node instanceof FakeSource && 'frequency' in node && (node.frequency as FakeParam).value === 6.3 && node.endsAt === Infinity
    const [source] = audio.ctx.nodes.filter(isTremor)
    return ([...source.outputs][0] as FakeGain).gain.value
  }

  it('is heard once, and the music is steady again in about 2 s', () => {
    session.enter(CALM)
    session.apply({ ...CALM, losses: [minor] })
    audio.advance(0.3)
    expect(heard('madnessBus')).toBeGreaterThan(0)
    const small = tremor()
    expect(small).toBeGreaterThan(0)
    audio.advance(2.2)
    expect(heard('madnessBus')).toBe(0)
    expect(tremor()).toBe(0)
    // Something else about the same loss
    session.apply({ ...CALM, losses: [{ ...minor, later: [{ event: { type: 'day_ended' }, found: 'sane' }] }], level: 2 })
    audio.advance(0.3)
    expect(heard('madnessBus')).toBe(0)

    session.apply({ ...CALM, losses: [minor, major] })
    audio.advance(0.3)
    expect(tremor()).toBeGreaterThan(small)
    audio.advance(3)
    expect(tremor()).toBeGreaterThan(0)
    audio.advance(6)
    expect(tremor()).toBe(0)
  })

  it('is not heard when the session opens, nor when a correction takes it out of the history', () => {
    session.enter({ ...CALM, losses: [minor, major] })
    session.apply({ ...CALM, losses: [minor] })
    session.apply({ ...CALM, losses: [] })
    audio.advance(0.3)
    expect(heard('madnessBus')).toBe(0)
    expect(tremor()).toBe(0)
  })

  it('leaves a tension until the Keeper decides, also when the session opens with it', () => {
    session.enter(tense())
    audio.advance(120)
    expect(heard('madnessBus')).toBeGreaterThan(0)
    session.apply(CALM)
    audio.advance(2)
    expectClean()
  })

  it('leaves nothing when it is undone', () => {
    session.enter(CALM)
    session.apply(tense(major))
    audio.advance(0.5)
    session.apply({ ...CALM, losses: [] }, { isUndo: true })
    audio.advance(0.05)
    expect(heard('madnessBus')).toBe(0)
    expect(tremor()).toBe(0)
  })

  it('is cut by "Parar tudo", and the tension waits for somebody else', async () => {
    session.enter(CALM)
    session.apply(tense(major))
    audio.advance(0.5)
    const { AssetPlayer } = await import('./AssetPlayer')
    AssetPlayer.stopAll()
    audio.advance(0.05)
    expect(heard('madnessBus')).toBe(0)
    expect(tremor()).toBe(0)
    session.apply({ ...tense(major), level: 2 })
    audio.advance(1)
    expect(heard('madnessBus')).toBe(0)
    session.apply({ ...tense(major), undecided: new Set([1, 2]) })
    audio.advance(1)
    expect(heard('madnessBus')).toBeGreaterThan(0)
    // The first one decided, and then lost again
    session.apply({ ...tense(major), undecided: new Set() })
    audio.advance(2)
    session.apply(tense(major))
    audio.advance(1)
    expect(heard('madnessBus')).toBeGreaterThan(0)
  })

  it('has no blow inside the vacuum that would come back with the sound', () => {
    session.enter({ ...CALM, isVacuum: true })
    session.apply({ ...CALM, isVacuum: true, losses: [major] })
    session.apply({ ...CALM, losses: [major] })
    audio.advance(0.5)
    expect(heard('madnessBus')).toBe(0)
  })

  it('leaves no timer and no source after the session', () => {
    session.enter(CALM)
    const timers = vi.getTimerCount()
    session.apply({ ...tense(major), bouts: bouts(2, 3) })
    audio.advance(1)
    session.leave()
    audio.advance(4)
    expectClean()
    expect(tremor()).toBe(0)
    expect(vi.getTimerCount()).toBe(timers)
  })
})

it('plays a chase from the state of the game, and stops it when the state has none', () => {
  session.enter(CALM)
  session.apply({ ...CALM, chase: CHASE })
  audio.advance(1)
  expect(heard('madnessBus')).toBeGreaterThan(0)
  session.apply(CALM)
  audio.advance(1.5)
  expectClean()
})

it('keeps the effects apart: ending one does not undo the others', () => {
  session.enter(CALM)
  session.apply({ ...CALM, isPushing: true, isVacuum: true, bouts: bouts(1) })
  audio.advance(2)
  expect(audio.level('ambientBus')).toBe(0)
  session.apply({ ...CALM, isPushing: true, bouts: bouts(1) })
  audio.advance(3)
  expect(audio.level('ambientBus')).toBeCloseTo(0.2 * 0.12)
  session.apply({ ...CALM, isPushing: true })
  audio.advance(4)
  expect(audio.level('ambientBus')).toBeCloseTo(0.2)
  session.apply(CALM)
  audio.advance(5)
  expectClean()
})

it('comes back from an undone loss at once: nobody recovered', () => {
  session.enter(CALM)
  session.apply({ ...CALM, threshold: 'abyss' })
  audio.advance(3)
  expect(audio.cutoff('ambientBus')).toBeCloseTo(200)
  session.apply(CALM, { isUndo: true })
  audio.advance(1.6)
  expect(audio.cutoff('ambientBus')).toBeCloseTo(20000)
  audio.advance(1)
  expectClean()
})

it('recovers from the abyss slowly, with a relapse on the way', () => {
  session.enter({ ...CALM, threshold: 'abyss' })
  audio.advance(3)
  session.apply(CALM)
  const at = (seconds: number) => {
    audio.advance(seconds)
    return audio.cutoff('ambientBus')
  }
  const better = at(12)
  const relapse = at(8)
  expect(better).toBeGreaterThan(200)
  expect(relapse).toBeLessThan(better)
  expect(at(20)).toBeCloseTo(20000)
})

describe('a continuous scene that follows the meter', () => {
  const scene = (replaces_mythos_layers: 0 | 1): ContinuousScene => ({
    id: 1, investigation_id: 1, name: 'Cais', notes: '', show_in_live: 1, position: 0, kind: 'continuous', music_mode: 'keep', playlist_id: null, music_asset_id: null,
    music_volume: 1, use_music_stems: 0, music_stems: [], replaces_mythos_layers, sting_mythos_scale: 0, spatial_stings: 0, mythos_level: null, ambience_layers: [], stings: [],
    sting_min_interval_s: 10, sting_max_interval_s: 20, crossfade_ms: 500
  })
  const play = async (replaces: 0 | 1) => {
    const { ContinuousScenePlayer } = await import('./ContinuousScenePlayer')
    ContinuousScenePlayer.play(scene(replaces), { find: () => undefined, playlist: () => undefined, onError: () => {} })
    return ContinuousScenePlayer
  }

  it('takes the place of the drone while it is on, and gives it back at the end or to a scene that does not', async () => {
    session.enter({ ...CALM, level: 2 })
    audio.advance(3)
    expect(heard('sfxBus')).toBeGreaterThan(0)
    const player = await play(1)
    audio.advance(3.1)
    expect(heard('sfxBus')).toBe(0)
    session.apply({ ...CALM, level: 3 })
    audio.advance(1)
    expect(heard('sfxBus')).toBe(0)
    player.stop()
    audio.advance(1)
    expect(heard('sfxBus')).toBeGreaterThan(0)
    await play(1)
    audio.advance(4)
    await play(0)
    audio.advance(1)
    expect(heard('sfxBus')).toBeGreaterThan(0)
  })

  it('hears of the level and of the vacuum, and leaves the next session as it was', async () => {
    session.enter(CALM)
    const player = await play(1)
    const moved = vi.spyOn(player, 'applySession')
    session.apply({ ...CALM, level: 3, isVacuum: true })
    expect(moved).toHaveBeenCalledWith(expect.objectContaining({ level: 3, isVacuum: true }))
    session.leave()
    audio.advance(4)
    expectClean()
    session.enter({ ...CALM, level: 2 })
    audio.advance(1)
    expect(heard('sfxBus')).toBeGreaterThan(0)
  })
})

it.each(['caught', 'escaped'] as const)('breaks the vacuum at once when they are %s, so that the end is heard', (lastEvent) => {
  session.enter({ ...CALM, chase: CHASE })
  session.apply({ ...CALM, chase: CHASE, isVacuum: true })
  audio.advance(1)
  expect(audio.level('madnessBus')).toBeCloseTo(0)
  const chase: ChaseState = { ...NO_CHASE, lastEvent, happenings: 1 }
  // The end of the chase comes first, and then the level that ends the vacuum
  session.apply({ ...CALM, chase, isVacuum: true })
  session.apply({ ...CALM, chase, level: 3 })
  audio.advance(0.05)
  expect(audio.level('madnessBus')).toBeCloseTo(1)
})
