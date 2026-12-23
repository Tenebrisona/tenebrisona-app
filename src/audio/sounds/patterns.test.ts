import { describe, expect, it } from 'vitest'
import { footstepPlan } from './footsteps'
import { clampBpm, createTempo, strokeGap } from './heartbeat'
import { industrialCycle } from './industrial'
import { sobPlan } from './stingers'
import { whisperPhrase } from './whispers'

/** Repeatable random numbers (mulberry32). */
function seeded(seed: number): () => number {
  let state = seed
  return () => {
    state = (state + 0x6d2b79f5) | 0
    let t = Math.imul(state ^ (state >>> 15), 1 | state)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

const SEEDS = Array.from({ length: 50 }, (_, i) => i)

function beats(tempo: ReturnType<typeof createTempo>, from: number, count: number): number[] {
  const times = [from]
  while (times.length < count) times.push(times[times.length - 1] + 60 / tempo.bpmAt(times[times.length - 1]))
  return times
}

describe('heartbeat tempo', () => {
  it('changes at the given beat and leaves the earlier ones alone', () => {
    const tempo = createTempo(60)
    tempo.rampTo(120, 2, 0)
    expect(tempo.bpmAt(1.9)).toBe(60)
    expect(beats(tempo, 2, 4)).toEqual([2, 2.5, 3, 3.5])
  })

  it('shortens every beat of a ramp and settles on the target', () => {
    const tempo = createTempo(60)
    tempo.rampTo(150, 0, 6)
    const times = beats(tempo, 0, 20)
    const gaps = times.slice(1).map((time, i) => time - times[i])
    gaps.slice(1).forEach((gap, i) => expect(gap).toBeLessThanOrEqual(gaps[i] + 1e-9))
    expect(gaps[0]).toBeCloseTo(1)
    expect(gaps.at(-1)).toBeCloseTo(0.4)
  })

  it('starts a second ramp from the rate reached so far', () => {
    const tempo = createTempo(60)
    tempo.rampTo(120, 0, 10)
    tempo.rampTo(60, 5, 10)
    expect(tempo.bpmAt(5)).toBeCloseTo(90)
    expect(tempo.bpmAt(10)).toBeCloseTo(75)
    expect(tempo.bpmAt(15)).toBe(60)
  })

  it('refuses rates that would stall or flood the scheduler', () => {
    expect(clampBpm(0)).toBe(20)
    expect(clampBpm(100000)).toBe(240)
    expect(clampBpm(NaN)).toBe(60)
  })

  it('keeps the second stroke in the first half of the beat', () => {
    for (let bpm = 20; bpm <= 240; bpm += 10) expect(strokeGap(60 / bpm)).toBeLessThan(30 / bpm)
  })
})

describe('industrialCycle', () => {
  it('leads with the heavy hit and keeps every hit inside the cycle', () => {
    for (const seed of SEEDS) {
      const { hits, length } = industrialCycle(60, seeded(seed))
      expect(length).toBe(4)
      expect(hits[0].at).toBe(0)
      for (const hit of hits.slice(1)) {
        expect(hit.at).toBeLessThan(length)
        expect(hit.level).toBeLessThan(hits[0].level)
      }
    }
  })
})

describe('whisperPhrase', () => {
  it('never overlaps syllables and ends with the last one', () => {
    for (const seed of SEEDS) {
      const { syllables, length } = whisperPhrase(seeded(seed))
      syllables.forEach((syllable, i) => {
        const end = syllable.at + syllable.consonantLength + syllable.vowelLength
        expect(end).toBeLessThanOrEqual(syllables[i + 1]?.at ?? length)
      })
    }
  })

  it('leaves 4 to 12 seconds of silence when sparse, and under 1 otherwise', () => {
    for (const seed of SEEDS) {
      const sparse = whisperPhrase(seeded(seed), { sparse: true })
      expect(sparse.pause).toBeGreaterThanOrEqual(4)
      expect(sparse.pause).toBeLessThanOrEqual(12)
      expect(sparse.syllables.length).toBeLessThanOrEqual(6)
      expect(whisperPhrase(seeded(seed)).pause).toBeLessThan(1)
    }
  })

  it('has an irregular rhythm', () => {
    const { syllables } = whisperPhrase(seeded(3))
    const gaps = syllables.slice(1).map((syllable, i) => syllable.at - syllables[i].at)
    expect(Math.max(...gaps)).toBeGreaterThan(Math.min(...gaps) * 1.3)
  })
})

describe('footstepPlan', () => {
  it('fits the duration and speeds up at the end', () => {
    for (const seed of SEEDS) {
      const steps = footstepPlan(10, seeded(seed))
      const gaps = steps.slice(1).map((step, i) => step.at - steps[i].at)
      expect(steps.at(-1)?.at).toBeLessThan(10)
      expect(steps.at(-1)?.at).toBeGreaterThan(9)
      expect(Math.max(...gaps.slice(-5))).toBeLessThan(Math.min(...gaps.slice(0, 5)))
    }
  })

  it('goes around the listener: both sides, front and back', () => {
    const steps = footstepPlan(8, seeded(1))
    expect(Math.min(...steps.map((step) => step.pan))).toBeLessThan(-0.8)
    expect(Math.max(...steps.map((step) => step.pan))).toBeGreaterThan(0.8)
    expect(Math.min(...steps.map((step) => step.behind))).toBeLessThan(0.1)
    expect(Math.max(...steps.map((step) => step.behind))).toBeGreaterThan(0.9)
  })

  it('always has a step, even with a useless duration', () => {
    for (const seconds of [0, -3, NaN]) expect(footstepPlan(seconds, seeded(1)).length).toBeGreaterThan(0)
  })
})

describe('sobPlan', () => {
  it('fits the duration without overlaps', () => {
    for (const seed of SEEDS) {
      for (const seconds of [0, 1, 6, 15]) {
        const sobs = sobPlan(seconds, seeded(seed))
        expect(sobs.length).toBeGreaterThan(0)
        sobs.forEach((sob, i) => {
          const limit = sobs[i + 1]?.at ?? Math.max(1, seconds) + 1e-9
          expect(sob.at + sob.length).toBeLessThanOrEqual(limit)
        })
      }
    }
  })
})
