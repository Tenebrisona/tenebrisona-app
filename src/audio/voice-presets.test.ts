import { describe, expect, it } from 'vitest'
import { knobsOf, turnKnob, VOICE_PRESETS } from './voice-presets'

const preset = (id: string) => VOICE_PRESETS.find((item) => item.id === id)!
const ids = (id: string) => knobsOf(preset(id)).map((knob) => knob.id)

describe('voice knobs', () => {
  it('shows the bubble knob only where there are bubbles', () => {
    expect(ids('deep-one')).toEqual(['pitchShift', 'reverbAmount', 'bubbleRate'])
    expect(ids('nyarlathotep')).toEqual(['pitchShift', 'reverbAmount'])
  })

  it('starts every preset inside the range of its knobs', () => {
    for (const item of VOICE_PRESETS) {
      for (const { id, min, max } of knobsOf(item)) {
        expect(item.params[id]).toBeGreaterThanOrEqual(min)
        expect(item.params[id]).toBeLessThanOrEqual(max)
      }
    }
  })

  it('turns a knob without touching the preset', () => {
    const { params } = preset('deep-one')
    expect(turnKnob(params, 'pitchShift', -3)).toEqual({ ...params, pitchShift: -3 })
    expect(params.pitchShift).toBe(-8)
  })

  it('holds the value inside the range and ignores what has no effect', () => {
    const { params } = preset('nyarlathotep')
    expect(turnKnob(params, 'reverbAmount', 4).reverbAmount).toBe(1)
    expect(turnKnob(params, 'bubbleRate', 4)).toBe(params)
    expect(turnKnob(params, 'pitchShift', NaN)).toBe(params)
  })
})
