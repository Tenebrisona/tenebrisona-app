import { describe, expect, it } from 'vitest'
import { DIALOGUE_MUSIC_FACTOR, effectiveSubmixGain, FULL_VOLUMES, NOTHING_MUTED, SUBMIX_CHANNELS, SUBMIX_RAMPS, submixRampSeconds, submixSignal } from './submix-rules'
import type { SubmixState } from './submix-rules'

const OPEN: SubmixState = { volumes: FULL_VOLUMES, muted: NOTHING_MUTED, dialogueMode: false }
const state = (change: { volumes?: Partial<SubmixState['volumes']>; muted?: Partial<SubmixState['muted']>; dialogueMode?: boolean }): SubmixState => ({
  volumes: { ...FULL_VOLUMES, ...change.volumes }, muted: { ...NOTHING_MUTED, ...change.muted }, dialogueMode: change.dialogueMode ?? false
})
const gains = (of: SubmixState) => SUBMIX_CHANNELS.map((channel) => effectiveSubmixGain(channel, of))

describe('effectiveSubmixGain', () => {
  it('is the volume of each channel', () => {
    expect(gains(OPEN)).toEqual([1, 1, 1])
    expect(gains(state({ volumes: { music: 0.4, ambience: 0.6, sfx: 0 } }))).toEqual([0.4, 0.6, 0])
  })

  it('is silence only in the channel that is muted, whatever its volume', () => {
    for (const [i, channel] of SUBMIX_CHANNELS.entries()) {
      const expected = [0.5, 0.5, 0.5]
      expected[i] = 0
      expect(gains(state({ volumes: { music: 0.5, ambience: 0.5, sfx: 0.5 }, muted: { [channel]: true } }))).toEqual(expected)
    }
  })

  it('lowers only the music in the dialogue mode, over the volume that it has, by about 15 dB', () => {
    expect(gains(state({ dialogueMode: true }))).toEqual([DIALOGUE_MUSIC_FACTOR, 1, 1])
    expect(gains(state({ dialogueMode: true, volumes: { music: 0.5, ambience: 0.7 } }))).toEqual([0.5 * DIALOGUE_MUSIC_FACTOR, 0.7, 1])
    expect(20 * Math.log10(DIALOGUE_MUSIC_FACTOR)).toBeCloseTo(-15, 0)
  })

  it('keeps a muted music in silence in the dialogue mode', () => {
    expect(gains(state({ dialogueMode: true, muted: { music: true } }))).toEqual([0, 1, 1])
  })
})

it('gives each change its own time, and a mute wins over the rest', () => {
  const dialogue = state({ dialogueMode: true })
  expect(submixRampSeconds('music', OPEN, state({ volumes: { music: 0.3 } }))).toBe(SUBMIX_RAMPS.slider)
  expect(submixRampSeconds('music', OPEN, dialogue)).toBe(SUBMIX_RAMPS.dialogueOn)
  expect(submixRampSeconds('music', dialogue, OPEN)).toBe(SUBMIX_RAMPS.dialogueOff)
  expect(submixRampSeconds('ambience', OPEN, dialogue)).toBe(SUBMIX_RAMPS.slider)
  expect(submixRampSeconds('music', OPEN, state({ dialogueMode: true, muted: { music: true } }))).toBe(SUBMIX_RAMPS.mute)
})

it('tells the button the strongest thing that the Keeper did, and leaves the dialogue mode to its own button', () => {
  expect(submixSignal(OPEN)).toBe('full')
  expect(submixSignal(state({ dialogueMode: true }))).toBe('full')
  expect(submixSignal(state({ volumes: { sfx: 0.99 } }))).toBe('lowered')
  expect(submixSignal(state({ volumes: { music: 0.5 }, muted: { ambience: true } }))).toBe('muted')
})
