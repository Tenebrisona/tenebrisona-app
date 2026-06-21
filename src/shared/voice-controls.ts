import type { VoiceParamId } from './voice-presets'

export interface VoiceControl {
  label: string
  format: (value: number) => string
}

const decimal = new Intl.NumberFormat('pt-BR', { minimumFractionDigits: 1, maximumFractionDigits: 1 })
const signed = new Intl.NumberFormat('pt-BR', { signDisplay: 'exceptZero', maximumFractionDigits: 1 })
const semitones = (value: number) => `${signed.format(value)} ${Math.abs(value) === 1 ? 'semitom' : 'semitons'}`
const percent = (value: number) => `${Math.round(value * 100)}%`
const decibels = (value: number) => `${signed.format(value)} dB`

/** How the screens name and write each parameter of a voice. */
export const VOICE_CONTROLS: Record<VoiceParamId, VoiceControl> = {
  pitch_semitones: { label: 'Tom', format: semitones },
  formant_shift: { label: 'Timbre', format: semitones },
  distortion_drive: { label: 'Distorção', format: percent },
  bubble_rate: { label: 'Velocidade do borbulho', format: (value) => (value === 0 ? 'desligado' : `${decimal.format(value)} por segundo`) },
  bubble_depth: { label: 'Profundidade do borbulho', format: percent },
  echo_delay_ms: { label: 'Tempo do eco', format: (value) => (value === 0 ? 'desligado' : `${Math.round(value)} ms`) },
  echo_feedback: { label: 'Repetição do eco', format: percent },
  stereo_spread: { label: 'Abertura do eco', format: percent },
  reverb_mix: { label: 'Reverberação', format: percent },
  eq_low_db: { label: 'Graves', format: decibels },
  eq_mid_db: { label: 'Médios', format: decibels },
  eq_high_db: { label: 'Agudos', format: decibels },
  target_lufs: { label: 'Nivelamento', format: (value) => `${decimal.format(value)} LUFS` },
  output_gain: { label: 'Ganho de saída', format: percent }
}
