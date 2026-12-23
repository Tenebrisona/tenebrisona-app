import { afterEach, beforeEach, expect, it } from 'vitest'
import { loadAudio, unloadAudio } from './testing/load-audio'
import type { LoadedAudio } from './testing/load-audio'
import { BOUT_KINDS } from '../shared/types/sanity.types'

let audio: LoadedAudio
let bouts: typeof import('./BoutSounds').BoutSounds

beforeEach(async () => {
  audio = await loadAudio()
  bouts = (await import('./BoutSounds')).BoutSounds
})
afterEach(unloadAudio)

const mix = () => ({
  ambient: audio.level('ambientBus'),
  sfx: audio.level('sfxBus'),
  cutoff: audio.cutoff('ambientBus')
})
const CLEAN = { ambient: 1, sfx: 1, cutoff: 20000 }
const heard = () => audio.playingOn('madnessBus').length

it.each(BOUT_KINDS)('%s is heard, lasts longer with more rounds, and leaves the sound clean', (kind) => {
  bouts.start(1, { kind, rounds: 1 })
  audio.advance(0.5)
  expect(heard()).toBeGreaterThan(0)
  expect(mix()).not.toEqual(CLEAN)
  audio.advance(12)
  expect(mix()).toEqual(CLEAN)
  expect(heard()).toBe(0)

  bouts.start(1, { kind, rounds: 10 })
  audio.advance(25)
  expect(mix()).not.toEqual(CLEAN)
  audio.advance(6)
  expect(mix()).toEqual(CLEAN)
  expect(heard()).toBe(0)
})

it('follows the newest bout, and goes back to the older one when it ends', () => {
  bouts.start(1, { kind: 'phobia', rounds: 10 })
  audio.advance(1)
  const older = mix()
  expect(older.ambient).toBeCloseTo(0.3)
  bouts.start(2, { kind: 'paranoia', rounds: 1 })
  audio.advance(1)
  expect(mix()).toMatchObject({ ambient: 0, sfx: 0 })

  audio.advance(11)
  expect(mix()).toEqual(older)
  bouts.end(1)
  audio.advance(3)
  expect(mix()).toEqual(CLEAN)
  expect(heard()).toBe(0)
})

it('keeps the newest mix when the older bout ends first', () => {
  bouts.start(1, { kind: 'phobia', rounds: 1 })
  bouts.start(2, { kind: 'paranoia', rounds: 10 })
  audio.advance(1)
  bouts.end(1)
  audio.advance(4)
  expect(mix()).toMatchObject({ ambient: 0, sfx: 0 })
})

it('replaces the bout of the same investigator, with the time of the new one', () => {
  bouts.start(1, { kind: 'faint', rounds: 1 })
  audio.advance(7)
  bouts.start(1, { kind: 'paranoia', rounds: 5 })
  audio.advance(5)
  // The first one would have ended by now
  expect(mix()).toMatchObject({ ambient: 0, sfx: 0 })
  audio.advance(15)
  expect(mix()).toEqual(CLEAN)
  expect(heard()).toBe(0)
})
