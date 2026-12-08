import { describe, expect, it } from 'vitest'
import { BRIDGE_SHAPES, classifyHarmonicBridge, DEFAULT_SECONDS, leadSeconds, matchTempo, MAX_WAIT_SECONDS, planMusicTransition, quantizeTransition } from './music-transition-plan'
import type { Rhythm, TransitionRequest } from './music-transition-plan'
import { NEW_ASSET } from '../shared/testing/new-asset'
import type { Asset } from '../shared/types/investigation.types'

const rhythm = (bpm: number | null, time_signature: Rhythm['time_signature'] = '4/4', start_ms = 0, first_sound_ms: number | null = null): Rhythm =>
  ({ bpm, time_signature, start_ms, first_sound_ms })
const music = (changes: Partial<Asset> = {}): Asset => ({ ...NEW_ASSET, id: 1, type: 'music', title: 'M', file_path: 'x', ...changes })

describe('a change asked by hand', () => {
  it.each([
    // At 120, a beat is 0.5 s
    ['4/4', 1.2, 0.8, 'bar'],
    ['4/4', 2, 0, 'bar'],
    ['4/4', 0.3, 0.2, 'beat'], // The bar is 1.7 s away
    ['3/4', 0.3, 1.2, 'bar'],
    ['3/4', 3.1, 0.4, 'beat'],
    ['5/4', 1.3, 1.2, 'bar'],
    ['5/4', 0.6, 0.4, 'beat'],
    ['6/8', 0.1, 0.9, 'bar'],
    [null, 1.2, 0.8, 'bar']
  ] as const)('in %s, at %d s, waits %d s for the %s', (signature, position, wait, on) => {
    const answer = quantizeTransition(rhythm(120, signature), position)
    expect(answer.on).toBe(on)
    expect(answer.wait).toBeCloseTo(wait, 9)
  })

  it('counts from the start of the cut, and as fast as it is heard', () => {
    expect(quantizeTransition(rhythm(120, '4/4', 700), 2).wait).toBeCloseTo(0.7)
    expect(quantizeTransition(rhythm(120), 1, 2)).toEqual({ wait: 0.5, on: 'bar' })
  })

  it('counts from the first sound when the cut starts in silence', () => {
    expect(quantizeTransition(rhythm(120, '4/4', 0, 700), 2).wait).toBeCloseTo(0.7)
    expect(quantizeTransition(rhythm(120, '4/4', 500, 700), 2).wait).toBeCloseTo(0.7)
    // The Keeper cut it later than that
    expect(quantizeTransition(rhythm(120, '4/4', 900, 700), 2).wait).toBeCloseTo(0.9)
    // Before it, the first beat is still to come
    expect(quantizeTransition(rhythm(120, '4/4', 0, 700), 0.2)).toEqual({ wait: expect.closeTo(0.5) as number, on: 'bar' })
  })

  it('leaves the source the time that it needs', () => {
    expect(quantizeTransition(rhythm(120), 1.95, 1, 0.15)).toMatchObject({ on: 'beat', wait: expect.closeTo(0.55) as number })
  })

  it('does not wait without a beat to follow', () => {
    for (const free of [rhythm(null), rhythm(120, 'free')]) expect(quantizeTransition(free, 1.3)).toEqual({ wait: 0, on: 'now' })
    // Slower than one beat in 1.25 s
    expect(quantizeTransition(rhythm(20), 0.5)).toEqual({ wait: 0, on: 'now' })
  })

  it('never waits more than 1.25 s, and is always on the grid', () => {
    for (const signature of ['4/4', '3/4', '6/8', '5/4'] as const) {
      for (let bpm = 20; bpm <= 300; bpm += 7) {
        for (let position = 0; position < 20; position += 0.37) {
          const { wait, on } = quantizeTransition(rhythm(bpm, signature), position, 1, 0.15)
          expect(wait).toBeLessThanOrEqual(MAX_WAIT_SECONDS)
          if (on === 'now') continue
          const beats = ((position + wait) * bpm) / 60
          expect(Math.abs(beats - Math.round(beats))).toBeLessThan(1e-6)
        }
      }
    }
  })
})

describe('the end of a track', () => {
  it('leads by the whole bars closest to the crossfade', () => {
    expect(leadSeconds(rhythm(90), 3000)).toBeCloseTo((60 / 90) * 4) // one bar, 2.67 s
    expect(leadSeconds(rhythm(140), 3000)).toBeCloseTo((60 / 140) * 8) // two, 3.43 s
    expect(leadSeconds(rhythm(90, '3/4'), 3000)).toBeCloseTo(4) // 1.5 bars, and a tie goes up
    expect(leadSeconds(rhythm(120), 10_000)).toBe(10)
    expect(leadSeconds(rhythm(120), 500)).toBe(0.5) // one beat
    expect(leadSeconds(rhythm(null), 3000)).toBe(3)
    expect(leadSeconds(rhythm(120, 'free'), 2500)).toBe(2.5)
    expect(leadSeconds(rhythm(120), 0)).toBe(0)
  })

  const atEnd = (bpm: number | null, position: number, remaining: number, changes: Partial<TransitionRequest> = {}) =>
    planMusicTransition({ outgoing: music({ bpm }), incoming: music(), position, speed: 1, remaining, lead: leadSeconds(rhythm(bpm), 3000), ...changes })

  it('starts the next track on a bar, and is over when the file is', () => {
    // At 90, the bar is 2.667 s, and the file ends 0.4 s after the bar 23
    const plan = atEnd(90, 55, 6.7333)
    expect((55 + plan.wait) / (8 / 3)).toBeCloseTo(22, 3)
    expect(plan.wait + plan.seconds).toBeCloseTo(6.7333)
  })

  it('takes the crossfade itself without a beat, and what is left when the file opened late', () => {
    expect(atEnd(null, 50, 10)).toMatchObject({ wait: 7, seconds: 3 })
    expect(atEnd(null, 58.5, 1.5, { earliest: 0.15 })).toMatchObject({ wait: 0.15, seconds: 1.35 })
    expect(atEnd(90, 59.99, 0.01).seconds).toBeGreaterThan(0)
  })
})

describe('the bridge', () => {
  const bridge = (a: Asset['key'], b: Asset['key'], bpmA: number | null = null, bpmB: number | null = null) =>
    classifyHarmonicBridge({ key: a, bpm: bpmA }, { key: b, bpm: bpmB })

  it('is open between keys that fit, and a veil between the ones that clash', () => {
    expect(bridge('Am', 'C')).toBe('harmonic')
    expect(bridge('Am', 'Em')).toBe('harmonic')
    expect(bridge('Am', 'Am', 100, 104)).toBe('harmonic')
    expect(bridge('Cm', 'F#m')).toBe('shadow_veil')
    expect(bridge('Am', 'C', 100, 125)).toBe('shadow_veil')
    expect(bridge('Am', 'C', 100, 200)).toBe('harmonic')
    expect(bridge(null, 'C')).toBe('neutral')
    expect(bridge('C', null)).toBe('neutral')
  })

  it('goes by the key that is heard, and not the one of the file', () => {
    const plan = (pitch_semitones: number) =>
      planMusicTransition({ outgoing: music({ key: 'Cm' }), incoming: music({ key: 'F#m', pitch_semitones }), position: 0, speed: 1 }).bridge
    expect(plan(0)).toBe('shadow_veil')
    expect(plan(6)).toBe('harmonic')
  })

  it('never lets both musics be bright at once, nor leaves a hole', () => {
    const { rise, outgoing, incoming } = BRIDGE_SHAPES.shadow_veil
    const cutoff = ({ from, to, start, end }: NonNullable<typeof outgoing>, u: number) =>
      from * (to / from) ** Math.min(1, Math.max(0, (u - start) / (end - start)))
    for (let u = 0; u <= 1; u += 0.01) {
      const gain = Math.sin((Math.PI / 2) * Math.max(0, (u - rise) / (1 - rise)))
      if (gain > 0) expect(Math.min(cutoff(outgoing!, u), cutoff(incoming!, u))).toBeLessThanOrEqual(550 + 1e-6)
      // At most 1.5 dB under a full crossfade
      expect(10 * Math.log10(Math.cos((Math.PI / 2) * u) ** 2 + gain ** 2)).toBeGreaterThan(-1.5)
    }
  })
})

describe('the tempo of the new music', () => {
  it('meets the old one only when they are within 4%', () => {
    expect(matchTempo({ key: null, bpm: 100 }, { key: null, bpm: 97 })).toBeCloseTo(100 / 97)
    expect(matchTempo({ key: null, bpm: 100 }, { key: null, bpm: 49 })).toBeCloseTo(50 / 49)
    expect(matchTempo({ key: null, bpm: 100 }, { key: null, bpm: 95 })).toBe(1)
    expect(matchTempo({ key: null, bpm: null }, { key: null, bpm: 95 })).toBe(1)
  })

  it('takes two bars to go back, and stays when nothing is to wait for', () => {
    const request = { outgoing: music({ bpm: 100, key: 'Am' }), incoming: music({ bpm: 98, key: 'C' }), position: 0.1, speed: 1 }
    expect(planMusicTransition(request)).toMatchObject({ speedRatio: expect.closeTo(100 / 98) as number, glideSeconds: expect.closeTo((60 / 98) * 8) as number })
    expect(planMusicTransition({ ...request, sync: false })).toMatchObject({ wait: 0, speedRatio: 1, bridge: 'harmonic' })
  })
})

it('lasts as long as it was asked to, as the longest fade of the two, or 2 s', () => {
  const plan = (changes: Partial<TransitionRequest>) => planMusicTransition({ outgoing: music(), incoming: music(), position: 0, speed: 1, ...changes }).seconds
  expect(plan({})).toBe(DEFAULT_SECONDS)
  expect(plan({ outgoing: music({ fade_out_ms: 5000 }), incoming: music({ fade_in_ms: 4000 }) })).toBe(5)
  expect(plan({ seconds: 8 })).toBe(8)
  expect(plan({ seconds: 8, remaining: 3 })).toBe(3)
})

it('does not veil an ambience', () => {
  const plan = planMusicTransition({ outgoing: music({ type: 'ambience' }), incoming: music({ key: 'C' }), position: 0, speed: 1 })
  expect(plan.bridge).toBe('harmonic')
})
