import { describe, expect, it } from 'vitest'
import { VOICE_NAME_MAX_LENGTH, VOICE_PARAM_IDS, VOICE_PARAM_RANGES } from '../shared/voice-presets'
import type { VoiceParamId } from '../shared/voice-presets'
import { echoFeedback } from './voice-dsp'
import { cleanVoice, copyVoice, knobsOf, knobValue, newVoice, toVoice, turnKnob, VOICE_PRESETS } from './voice-presets'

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
        expect(knobValue(item, id)).toBeGreaterThanOrEqual(min)
        expect(knobValue(item, id)).toBeLessThanOrEqual(max)
      }
    }
  })

  it('turns a knob without touching the preset', () => {
    const voice = preset('deep-one')
    expect(turnKnob(voice, 'pitchShift', -3)).toEqual({ ...voice, params: { ...voice.params, pitchShift: -3 } })
    expect(voice.params.pitchShift).toBe(-8)
  })

  it('holds the value inside the range and ignores what has no effect', () => {
    const voice = preset('nyarlathotep')
    expect(turnKnob(voice, 'reverbAmount', 4).params.reverbAmount).toBe(1)
    expect(turnKnob(voice, 'bubbleRate', 4)).toBe(voice)
    expect(turnKnob(voice, 'pitchShift', NaN)).toBe(voice)
  })

  it('gives a voice of the Keeper the knobs chosen for it, in its own scale', () => {
    const voice = toVoice('custom-1', { ...newVoice([]), quick_knobs: ['eq_low_db', 'reverb_mix'] })
    expect(knobsOf(voice).map(({ id }) => id)).toEqual(['eq_low_db', 'reverb_mix'])
    const turned = turnKnob(voice, 'eq_low_db', 30)
    expect(knobValue(turned, 'eq_low_db')).toBe(12)
    expect(turned.params.eqLowDb).toBe(12)
    expect(knobValue(voice, 'eq_low_db')).toBe(0)
    expect(turnKnob(voice, 'pitch_semitones', 3)).toBe(voice)
  })
})

describe('new voices', () => {
  it('copies a native voice with every parameter of its sound', () => {
    for (const voice of VOICE_PRESETS) {
      const copy = copyVoice(voice, [])
      for (const id of VOICE_PARAM_IDS) {
        expect(copy[id], id).toBeGreaterThanOrEqual(VOICE_PARAM_RANGES[id].min)
        expect(copy[id], id).toBeLessThanOrEqual(VOICE_PARAM_RANGES[id].max)
      }
      const { params } = toVoice('custom-1', copy)
      const { pitchShift, distortion, echoDelay, bubbleRate, echoSpread = 0, reverbAmount } = voice.params
      expect(params).toMatchObject({ pitchShift, distortion, echoDelay, echoSpread, reverbMix: 0, formantShift: 0 })
      expect(params.bubbleRate).toBe(bubbleRate)
      expect(params.reverbAmount).toBeCloseTo(reverbAmount)
      expect(params.echoFeedback).toBeCloseTo(echoFeedback(reverbAmount))
      const { eqLowDb = 0, eqMidDb = 0, eqHighDb = 0 } = voice.params
      expect(params).toMatchObject({ eqLowDb, eqMidDb, eqHighDb })
    }
  })

  it('copies the radio with its band and its noise, which another voice may use too', () => {
    const { params, custom } = toVoice('custom-1', copyVoice(preset('radio-1920'), []))
    for (const [name, value] of Object.entries(preset('radio-1920').params)) {
      // A copy is measured by itself
      if (name !== 'level') expect(params[name as keyof typeof params], name).toBeCloseTo(value)
    }
    expect(custom!.quick_knobs).toContain('radio_mix')
    for (const id of ['deep-one', 'nyarlathotep', 'cultist', 'shoggoth']) expect(copyVoice(preset(id), []).radio_mix, id).toBe(0)
    const far = toVoice('custom-2', { ...copyVoice(preset('nyarlathotep'), []), radio_mix: 1 })
    expect(far.params).toMatchObject({ pitchShift: preset('nyarlathotep').params.pitchShift, radio: 1 })
  })

  it('compares with a clean voice that is as loud as the one it is compared to', () => {
    const own = toVoice('custom-1', { ...newVoice([]), pitch_semitones: 5, distortion_drive: 1, target_lufs: -25, output_gain: 2 })
    const plain = toVoice('custom-1', { ...newVoice([]), bubble_depth: 0, echo_feedback: 0 })
    expect(cleanVoice(own)).toMatchObject({ params: plain.params, custom: { target_lufs: -25, output_gain: 2 } })
    expect(cleanVoice(preset('cultist'))).toMatchObject({ params: plain.params, custom: { target_lufs: -17, output_gain: 1 } })
  })

  it('changes nothing until its controls move, and each main control turns its effect on', () => {
    const data = newVoice([])
    expect(toVoice('custom-1', data).params).toMatchObject({ pitchShift: 0, distortion: 0, reverbAmount: 0, echoFeedback: 0, reverbMix: 0, bubbleRate: undefined })
    const params = (change: Partial<Record<VoiceParamId, number>>) => toVoice('custom-1', { ...data, ...change }).params
    expect(params({ bubble_rate: 3 })).toMatchObject({ bubbleRate: 3, bubbleDepth: 0.5 })
    expect(params({ echo_delay_ms: 200 }).reverbAmount).toBeGreaterThan(0)
  })

  it('never repeats a name nor passes its limit', () => {
    expect(newVoice(['Nova voz', 'Nova voz 2']).name).toBe('Nova voz 3')
    expect(copyVoice(preset('cultist'), []).name).toBe('Cultista (cópia)')
    const long = { ...newVoice([]), name: 'x'.repeat(VOICE_NAME_MAX_LENGTH) }
    const { name } = copyVoice(toVoice('custom-1', long), [long.name])
    expect(name).not.toBe(long.name)
    expect(name.length).toBeLessThanOrEqual(VOICE_NAME_MAX_LENGTH)
  })
})
