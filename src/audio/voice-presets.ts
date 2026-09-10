import { echoAmount, echoFeedback } from './voice-dsp'
import { t } from '../shared/i18n'
import { NO_VOICE_TEXTS, VOICE_NAME_MAX_LENGTH, VOICE_PARAM_IDS, VOICE_PARAM_RANGES } from '../shared/voice-presets'
import type { CustomVoiceData, VoiceParamId } from '../shared/voice-presets'
import type { VoiceKnob, VoiceKnobId, VoiceParams, VoicePreset } from '../shared/types/audio.types'

/** Everything the chain can do. What a voice leaves out changes nothing in it. */
export interface ChainParams extends VoiceParams {
  /** In semitones; negative is a larger throat. */
  formantShift?: number
  /** From 0 to 1. */
  bubbleDepth?: number
  /** Level of each echo relative to the one before. Without it, reverbAmount decides. */
  echoFeedback?: number
  /** From 0 to 1. */
  reverbMix?: number
  eqLowDb?: number
  eqMidDb?: number
  eqHighDb?: number
  /** From 0 to 1: the narrow band and the noise of a record of 1920. Only native voices have it. */
  radio?: number
}

/** The bubbles of the native voices, in the scale of the ones that the Keeper creates. */
export const NATIVE_BUBBLE_DEPTH = 0.5

export const VOICE_PRESETS: readonly (VoicePreset & { params: ChainParams })[] = [
  {
    id: 'deep-one',
    // Getters, so that the names follow the language
    get name() {
      return t('voiceStudio.preset.deep-one')
    },
    params: { pitchShift: -8, reverbAmount: 0.7, distortion: 0.3, echoDelay: 0.12, bubbleRate: 4, level: 2.8 }
  },
  {
    id: 'nyarlathotep',
    name: 'Nyarlathotep',
    params: { pitchShift: -4, reverbAmount: 0.95, distortion: 0.6, echoDelay: 0.3, echoSpread: 1, level: 0.95 }
  },
  {
    id: 'cultist',
    get name() {
      return t('voiceStudio.preset.cultist')
    },
    params: { pitchShift: -2, reverbAmount: 0.3, distortion: 0.15, echoDelay: 0.05, level: 2.3 }
  },
  {
    id: 'shoggoth',
    name: 'Shoggoth',
    params: { pitchShift: -12, reverbAmount: 0.8, distortion: 0.9, echoDelay: 0.2, bubbleRate: 2, level: 1.9 }
  },
  {
    id: 'radio-1920',
    get name() {
      return t('voiceStudio.preset.radio-1920')
    },
    // The equalizer leans the same way as the band, so that a copy, which has no band, still comes close
    params: { pitchShift: 0, reverbAmount: 0, distortion: 0.25, echoDelay: 0.06, eqLowDb: -12, eqMidDb: 4, eqHighDb: -12, radio: 1, level: 3.15 }
  }
]

/** A native voice, or one that the Keeper created. */
export interface Voice {
  id: string
  name: string
  params: ChainParams
  /** Only in the ones that the Keeper created: `params` comes from it, and the level comes from a measurement. */
  custom?: CustomVoiceData
}

export type KnobId = VoiceKnobId | VoiceParamId
export type Knob = Omit<VoiceKnob, 'id'> & { id: KnobId }

const VOICE_KNOBS: readonly VoiceKnob[] = [
  { id: 'pitchShift', min: -12, max: 12, step: 1 },
  { id: 'reverbAmount', min: 0, max: 1, step: 0.01 },
  { id: 'bubbleRate', min: 0.5, max: 12, step: 0.5 }
]

export const customVoiceId = (id: number): string => `custom-${id}`

export function toChainParams(data: CustomVoiceData): ChainParams {
  const hasBubbles = data.bubble_rate > 0 && data.bubble_depth > 0
  const hasEcho = data.echo_delay_ms > 0
  return {
    pitchShift: data.pitch_semitones,
    formantShift: data.formant_shift,
    distortion: data.distortion_drive,
    bubbleRate: hasBubbles ? data.bubble_rate : undefined,
    bubbleDepth: data.bubble_depth,
    reverbAmount: hasEcho ? echoAmount(data.echo_feedback) : 0,
    echoFeedback: hasEcho ? data.echo_feedback : 0,
    echoDelay: data.echo_delay_ms / 1000,
    echoSpread: data.stereo_spread,
    reverbMix: data.reverb_mix,
    eqLowDb: data.eq_low_db,
    eqMidDb: data.eq_mid_db,
    eqHighDb: data.eq_high_db
  }
}

export const toVoice = (id: string, custom: CustomVoiceData): Voice =>
  ({ id, name: custom.name, params: toChainParams(custom), custom })

/** Only the knobs that change something in this voice. */
export const knobsOf = ({ params, custom }: Voice): Knob[] =>
  custom
    ? custom.quick_knobs.map((id) => ({ id, ...VOICE_PARAM_RANGES[id] }))
    : VOICE_KNOBS.filter(({ id }) => params[id] !== undefined)

export function knobValue({ params, custom }: Voice, id: KnobId): number | undefined {
  const values: Partial<Record<KnobId, number>> = custom ?? (params as Partial<Record<VoiceKnobId, number>>)
  return values[id]
}

/** The voice with one knob turned. A knob that it does not have changes nothing. */
export function turnKnob(voice: Voice, id: KnobId, value: number): Voice {
  const knob = knobsOf(voice).find((item) => item.id === id)
  if (!knob || !Number.isFinite(value)) return voice
  const next = Math.min(knob.max, Math.max(knob.min, value))
  if (voice.custom) return toVoice(voice.id, { ...voice.custom, [id]: next })
  return { ...voice, params: { ...voice.params, [id]: next } }
}

const NEUTRAL = Object.fromEntries(
  VOICE_PARAM_IDS.map((id) => [id, VOICE_PARAM_RANGES[id].neutral])
) as Record<VoiceParamId, number>

/** Not taken yet, and within the limit: "Profundo 2", "Profundo 3"… */
function freeName(base: string, taken: readonly string[]): string {
  for (let n = 1; ; n++) {
    const suffix = n === 1 ? '' : ` ${n}`
    const name = base.slice(0, VOICE_NAME_MAX_LENGTH - suffix.length).trimEnd() + suffix
    if (!taken.includes(name)) return name
  }
}

/** A voice that only levels the speech, until its controls are moved. */
export const newVoice = (taken: readonly string[]): CustomVoiceData => ({
  ...NEUTRAL,
  ...NO_VOICE_TEXTS,
  // Ready for when their speed and their time leave zero
  bubble_depth: NATIVE_BUBBLE_DEPTH,
  echo_feedback: 0.3,
  name: freeName(t('voiceStudio.newVoiceName'), taken),
  quick_knobs: ['pitch_semitones', 'reverb_mix']
})

/** How loud the native voices come out, so that a copy of one is as loud as it. */
const NATIVE_LUFS: Record<string, number> = { 'deep-one': -17.5, nyarlathotep: -17, cultist: -17, shoggoth: -17, 'radio-1920': -15 }

/** Whether a copy sounds the same: the controls have neither the band nor the noise of the radio. */
export const isCopyExact = ({ params }: Voice): boolean => !params.radio

/** What the Keeper says without any effect, as loud as this voice, to compare them. */
export const cleanVoice = ({ id, custom }: Voice): Voice =>
  toVoice('clean', {
    ...NEUTRAL,
    ...NO_VOICE_TEXTS,
    name: '',
    quick_knobs: [],
    target_lufs: custom?.target_lufs ?? NATIVE_LUFS[id] ?? NEUTRAL.target_lufs,
    output_gain: custom?.output_gain ?? 1
  })

/** The same sound, now with every control. See isCopyExact. */
export function copyVoice({ id, name, params, custom }: Voice, taken: readonly string[]): CustomVoiceData {
  const copyName = freeName(t('voiceStudio.copyName', { name }), taken)
  if (custom) {
    const values = Object.fromEntries(VOICE_PARAM_IDS.map((param) => [param, custom[param]])) as Record<VoiceParamId, number>
    const { npc_role, campaign_hint, acting_notes } = custom
    return { ...values, npc_role, campaign_hint, acting_notes, name: copyName, quick_knobs: [...custom.quick_knobs] }
  }
  const hasBubbles = params.bubbleRate !== undefined
  return {
    ...NEUTRAL,
    ...NO_VOICE_TEXTS,
    name: copyName,
    pitch_semitones: params.pitchShift,
    distortion_drive: params.distortion,
    bubble_rate: params.bubbleRate ?? 0,
    bubble_depth: NATIVE_BUBBLE_DEPTH,
    echo_delay_ms: params.echoDelay * 1000,
    echo_feedback: echoFeedback(params.reverbAmount),
    stereo_spread: params.echoSpread ?? 0,
    eq_low_db: params.eqLowDb ?? 0,
    eq_mid_db: params.eqMidDb ?? 0,
    eq_high_db: params.eqHighDb ?? 0,
    target_lufs: NATIVE_LUFS[id] ?? NEUTRAL.target_lufs,
    quick_knobs: ['pitch_semitones', 'echo_feedback', ...(hasBubbles ? ['bubble_rate' as const] : [])]
  }
}
