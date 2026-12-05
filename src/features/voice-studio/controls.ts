import type { VoiceParamId } from '../../shared/voice-presets'

export interface ControlGroup {
  /** Its title is `voiceStudio.group.<id>`, and its hint, `voiceStudio.group.<id>Hint`. */
  id: 'creature' | 'bubble' | 'echo' | 'place' | 'eq' | 'output'
  params: readonly VoiceParamId[]
  /** With this one at zero, the others of the group change nothing. */
  master?: VoiceParamId
  hint?: 'voiceStudio.group.creatureHint' | 'voiceStudio.group.outputHint'
}

export const CONTROL_GROUPS: readonly ControlGroup[] = [
  {
    id: 'creature',
    params: ['pitch_semitones', 'formant_shift', 'distortion_drive'],
    hint: 'voiceStudio.group.creatureHint'
  },
  { id: 'bubble', params: ['bubble_rate', 'bubble_depth'], master: 'bubble_rate' },
  { id: 'echo', params: ['echo_delay_ms', 'echo_feedback', 'stereo_spread'], master: 'echo_delay_ms' },
  { id: 'place', params: ['reverb_mix', 'radio_mix'] },
  { id: 'eq', params: ['eq_low_db', 'eq_mid_db', 'eq_high_db'] },
  {
    id: 'output',
    params: ['target_lufs', 'output_gain'],
    hint: 'voiceStudio.group.outputHint'
  }
]
