import { describe, expect, it } from 'vitest'
import { estimateTempo } from './tempo'
import { RATE } from './test-signals'
import { play } from './test-songs'
import type { Song } from './test-songs'
import { OCTAVE_EVALUATION, OCTAVE_TRAINING } from './test-songs-octave'

const SLOW_TEST = 240_000
const isNear = (bpm: number, expected: number) => Math.abs(bpm / expected - 1) < 0.01

/** How many tempos are right, and how many are the other reading of drums at half the speed. */
function measure(songs: Song[]): { right: number; other: number } {
  let [right, other] = [0, 0]
  for (const song of songs) {
    const bpm = estimateTempo(play(song), song.rate ?? RATE)?.bpm ?? 0
    if (isNear(bpm, song.bpm)) right++
    else if (song.orBpm?.some((expected) => isNear(bpm, expected))) other++
  }
  return { right, other }
}

// These totals are what was measured, not a goal: a change to the analysis must not lower either of them
describe('the choice between a tempo, its half and its double', () => {
  it('is right in 54 of the 69 rhythms to adjust with', () => {
    const { right, other } = measure(OCTAVE_TRAINING)
    expect(right).toBeGreaterThanOrEqual(54)
    expect(right + other).toBeGreaterThanOrEqual(55)
  }, SLOW_TEST)

  it('is right in 50 of the 61 rhythms kept aside', () => {
    const { right, other } = measure(OCTAVE_EVALUATION)
    expect(right).toBeGreaterThanOrEqual(50)
    expect(right + other).toBeGreaterThanOrEqual(52)
  }, SLOW_TEST)

  it('has no single answer: rock at 70 and half-time drums at 140 can be the same sound', () => {
    const song = OCTAVE_TRAINING.find(({ name }) => name === 'driving rock 70')!
    const { grid, chordBeats, voices } = song.groove
    const halfTime = { ...song, bpm: 140, groove: { grid: grid / 2, chordBeats: chordBeats * 2, voices } }
    expect(play({ ...halfTime, seconds: 10 })).toEqual(play({ ...song, seconds: 10 }))
  })
})
