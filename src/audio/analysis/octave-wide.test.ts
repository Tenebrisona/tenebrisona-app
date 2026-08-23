import { describe, expect, it } from 'vitest'
import { estimateTempo } from './tempo'
import { RATE } from './test-signals'
import { play } from './test-songs'
import type { Song } from './test-songs'
import { WIDE_HELD_OUT, WIDE_TUNING } from './test-songs-octave-wide'
import type { Kind } from './test-songs-octave-wide'

const FULL_TEST = 600_000
const isNear = (bpm: number, expected: number) => Math.abs(bpm / expected - 1) < 0.01
const tempoOf = (song: Song) => estimateTempo(play(song), song.rate ?? RATE)?.bpm ?? 0

/** What was measured, not a goal. Raise a number when the analysis improves; never change a rhythm for it. */
const RIGHT: Record<'tuning' | 'heldOut', Record<Kind, number>> = {
  // 55 of 61
  tuning: { 'slow drums': 11, 'funk': 8, 'fast swing': 8, 'waltz without drums': 8, 'no percussion': 8, 'ordinary drums': 12 },
  // 54 of 61, against 44 before the clues of swing and of the bar
  heldOut: { 'slow drums': 10, 'funk': 9, 'fast swing': 8, 'waltz without drums': 6, 'no percussion': 9, 'ordinary drums': 12 }
}

describe('the tempo octave by kind of music', () => {
  it('is right in the first rhythm of every kind', () => {
    const wrong = WIDE_TUNING.map(({ songs: [song] }) => song).filter((song) => !isNear(tempoOf(song), song.bpm))
    expect(wrong.map(({ name }) => name)).toEqual([])
  }, 60_000)

  it('goes past 200 BPM for swing', () => {
    const bebop = WIDE_TUNING.flatMap(({ songs }) => songs).find(({ name }) => name === 'bebop trio 236')!
    expect(tempoOf(bebop)).toSatisfy((bpm: number) => isNear(bpm, 236))
  }, 60_000)

  // All 122 rhythms take minutes: run them with TEMPO_FULL=1
  it.runIf(process.env.TEMPO_FULL).each([
    ...WIDE_TUNING.map((group) => ({ set: 'tuning' as const, ...group })),
    ...WIDE_HELD_OUT.map((group) => ({ set: 'heldOut' as const, ...group }))
  ])('still finds as many: $set, $kind', ({ set, kind, songs }) => {
    const right = songs.filter((song) => isNear(tempoOf(song), song.bpm))
    expect(right.length).toBeGreaterThanOrEqual(RIGHT[set][kind])
  }, FULL_TEST)
})
