import type { VoiceKnob, VoiceKnobId, VoiceParams, VoicePreset } from '../shared/types/audio.types'

export const VOICE_PRESETS: readonly VoicePreset[] = [
  {
    id: 'deep-one',
    name: 'Profundo',
    params: { pitchShift: -8, reverbAmount: 0.7, distortion: 0.3, echoDelay: 0.12, bubbleRate: 4, level: 2.8 }
  },
  {
    id: 'nyarlathotep',
    name: 'Nyarlathotep',
    params: { pitchShift: -4, reverbAmount: 0.95, distortion: 0.6, echoDelay: 0.3, echoSpread: 1, level: 0.95 }
  },
  {
    id: 'cultist',
    name: 'Cultista',
    params: { pitchShift: -2, reverbAmount: 0.3, distortion: 0.15, echoDelay: 0.05, level: 2.3 }
  },
  {
    id: 'shoggoth',
    name: 'Shoggoth',
    params: { pitchShift: -12, reverbAmount: 0.8, distortion: 0.9, echoDelay: 0.2, bubbleRate: 2, level: 1.9 }
  }
]

const VOICE_KNOBS: readonly VoiceKnob[] = [
  { id: 'pitchShift', min: -12, max: 12, step: 1 },
  { id: 'reverbAmount', min: 0, max: 1, step: 0.01 },
  { id: 'bubbleRate', min: 0.5, max: 12, step: 0.5 }
]

/** Only the knobs that change something in this preset. */
export const knobsOf = ({ params }: VoicePreset): VoiceKnob[] =>
  VOICE_KNOBS.filter(({ id }) => params[id] !== undefined)

/** New parameters with one knob turned. A knob that the preset does not have changes nothing. */
export function turnKnob(params: VoiceParams, id: VoiceKnobId, value: number): VoiceParams {
  const knob = VOICE_KNOBS.find((item) => item.id === id)
  if (!knob || params[id] === undefined || !Number.isFinite(value)) return params
  return { ...params, [id]: Math.min(knob.max, Math.max(knob.min, value)) }
}
