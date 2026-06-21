import type { VoiceParamId } from '../../shared/voice-presets'

export interface ControlGroup {
  title: string
  params: readonly VoiceParamId[]
  /** With this one at zero, the others of the group change nothing. */
  master?: VoiceParamId
  hint?: string
}

export const CONTROL_GROUPS: readonly ControlGroup[] = [
  {
    title: 'Criatura',
    params: ['pitch_semitones', 'formant_shift', 'distortion_drive'],
    hint: 'Timbre abaixo de zero soa como uma garganta maior; acima, menor. O tom não muda.'
  },
  { title: 'Borbulho', params: ['bubble_rate', 'bubble_depth'], master: 'bubble_rate' },
  { title: 'Eco', params: ['echo_delay_ms', 'echo_feedback', 'stereo_spread'], master: 'echo_delay_ms' },
  { title: 'Lugar', params: ['reverb_mix'] },
  { title: 'Equalização', params: ['eq_low_db', 'eq_mid_db', 'eq_high_db'] },
  {
    title: 'Saída',
    params: ['target_lufs', 'output_gain'],
    hint: 'O nivelamento deixa a fala sempre perto desse volume, com qualquer efeito. As vozes nativas ficam perto de −18 LUFS.'
  }
]
