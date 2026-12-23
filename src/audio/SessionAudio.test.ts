import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { loadAudio, unloadAudio } from './testing/load-audio'
import type { LoadedAudio } from './testing/load-audio'
import type { SessionSoundState } from './SessionAudio'
import type { BusName } from './AudioEngine'

const BUSES: BusName[] = ['ambientBus', 'sfxBus', 'voiceBus', 'madnessBus']
const CALM: SessionSoundState = {
  threshold: 'normal', isScarred: false, bouts: new Map(), silentBouts: new Set(), level: 1, isVacuum: false, isPushing: false, lastPush: null
}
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
    ['everything at once', { threshold: 'broken', isScarred: true, level: 3, isPushing: true, bouts: bouts(1) }]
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
  it('starts and ends the sound with the bout, but not one that began before the screen opened', () => {
    session.enter({ ...CALM, bouts: bouts(1) })
    audio.advance(1)
    expect(heard('madnessBus')).toBe(0)
    session.apply({ ...CALM, bouts: bouts(1, 2) })
    audio.advance(1)
    expect(heard('madnessBus')).toBeGreaterThan(0)
    expect(audio.level('ambientBus')).toBe(0)
    session.apply({ ...CALM, bouts: bouts(1) })
    audio.advance(3)
    expectClean()
  })

  it('does not start over when the dead come back in the same bout', () => {
    session.enter(CALM)
    session.apply({ ...CALM, bouts: bouts(1) })
    audio.advance(30)
    expectClean()
    session.apply({ ...CALM, silentBouts: new Set([1]) })
    audio.advance(1)
    session.apply({ ...CALM, bouts: bouts(1) })
    audio.advance(1)
    expectClean()
    // The next bout is another one
    session.apply(CALM)
    session.apply({ ...CALM, bouts: bouts(1) })
    audio.advance(1)
    expect(heard('madnessBus')).toBeGreaterThan(0)
  })

  it('does not start over when something else changes', () => {
    session.enter(CALM)
    session.apply({ ...CALM, bouts: bouts(1) })
    audio.advance(10)
    session.apply({ ...CALM, bouts: bouts(1), level: 2 })
    // The first 16 seconds are over; a second start would still hold the music
    audio.advance(10)
    expect(audio.level('ambientBus')).toBe(1)
  })
})

it('keeps the effects apart: ending one does not undo the others', () => {
  session.enter(CALM)
  session.apply({ ...CALM, isPushing: true, isVacuum: true, bouts: bouts(1) })
  audio.advance(2)
  expect(audio.level('ambientBus')).toBe(0)
  session.apply({ ...CALM, isPushing: true, bouts: bouts(1) })
  audio.advance(3)
  expect(audio.level('ambientBus')).toBe(0)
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
