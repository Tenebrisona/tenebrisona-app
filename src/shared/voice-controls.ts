import { formatNumber, t, tn } from './i18n/index.js'
import type { MessageKey } from './i18n/index.js'
import type { VoiceParamId } from './voice-presets.js'

export interface VoiceControl {
  /** In the current language. */
  readonly label: string
  format: (value: number) => string
}

const decimal = (value: number) => formatNumber(value, { minimumFractionDigits: 1, maximumFractionDigits: 1 })
const signed = (value: number) => formatNumber(value, { signDisplay: 'exceptZero', maximumFractionDigits: 1 })
const semitones = (value: number) => tn('voiceStudio.semitones', Math.abs(value), { value: signed(value) })
const percent = (value: number) => `${Math.round(value * 100)}%`
const decibels = (value: number) => `${signed(value)} dB`

type LabelKey = Extract<MessageKey, `voiceStudio.param.${string}`>

/** A getter for the label, so that it follows the language. */
const control = (key: LabelKey, format: VoiceControl['format']): VoiceControl => ({
  get label() {
    return t(key)
  },
  format
})

/** How the screens name and write each parameter of a voice. */
export const VOICE_CONTROLS: Record<VoiceParamId, VoiceControl> = {
  pitch_semitones: control('voiceStudio.param.pitch', semitones),
  formant_shift: control('voiceStudio.param.formant', semitones),
  distortion_drive: control('voiceStudio.param.distortion', percent),
  bubble_rate: control('voiceStudio.param.bubbleRate', (value) => (value === 0 ? t('voiceStudio.off') : t('voiceStudio.perSecond', { value: decimal(value) }))),
  bubble_depth: control('voiceStudio.param.bubbleDepth', percent),
  echo_delay_ms: control('voiceStudio.param.echoTime', (value) => (value === 0 ? t('voiceStudio.off') : `${Math.round(value)} ms`)),
  echo_feedback: control('voiceStudio.param.echoRepeat', percent),
  stereo_spread: control('voiceStudio.param.echoSpread', percent),
  reverb_mix: control('voiceStudio.param.reverb', percent),
  radio_mix: control('voiceStudio.param.radio', percent),
  eq_low_db: control('voiceStudio.param.low', decibels),
  eq_mid_db: control('voiceStudio.param.mid', decibels),
  eq_high_db: control('voiceStudio.param.high', decibels),
  target_lufs: control('voiceStudio.param.leveling', (value) => `${decimal(value)} LUFS`),
  output_gain: control('voiceStudio.param.gain', percent)
}
