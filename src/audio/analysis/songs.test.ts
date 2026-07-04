import { describe, expect, it } from 'vitest'
import { analyze } from './analyze'
import { RATE } from './test-signals'
import { CALIBRATION, HELD_OUT, play } from './test-songs'
import type { Song } from './test-songs'

const SLOW_TEST = 30_000
const run = (song: Song) => analyze({ samples: play(song), sampleRate: song.rate ?? RATE })
const isNear = (bpm: number | undefined, expected: number) => bpm !== undefined && Math.abs(bpm / expected - 1) < 0.01

/** Known errors, all by exactly half or double. They are here so that nobody takes them for solved. */
const WRONG_OCTAVE = new Map([['rock 70', 140], ['funk 70', 140], ['funk 92', 184], ['offbeatDrums 70', 140], ['swing 165', 82.5]])
const WRONG_KEY = new Map([['breakbeat 165', 'B'], ['swing 165', 'none'], ['threeOverTwo 165', 'F']])

describe('songs that chose the numbers of the analysis', () => {
  it.each(CALIBRATION.map((song) => [song.name, song] as const))('%s', (name, song) => {
    const { tempo, key } = run(song)
    expect(tempo?.bpm).toSatisfy((bpm: number) => isNear(bpm, WRONG_OCTAVE.get(name) ?? song.bpm))
    expect(key?.key ?? 'none').toBe(WRONG_KEY.get(name) ?? song.key)
  }, SLOW_TEST)
})

// The totals only guard what was measured: raise them when the analysis improves, never adjust it to these songs
describe('songs that the analysis was not adjusted to', () => {
  const answers = HELD_OUT.map((song) => ({ song, ...run(song) }))

  it('finds the tempo of 19 in 20', () => {
    const wrong = answers.filter(({ song, tempo }) => !isNear(tempo?.bpm, song.bpm)).map(({ song }) => song.name)
    expect(wrong).toEqual(['bossa'])
  })

  it('finds the key of 14 in 20, and one more shares its notes with the answer', () => {
    const right = answers.filter(({ song, key }) => key?.key === song.key)
    expect(right.length).toBeGreaterThanOrEqual(14)
    const shared = answers.filter(({ song, key }) => song.orKey && key?.key === song.orKey)
    expect(shared.map(({ song }) => song.name)).toEqual(['music box'])
  })
})
