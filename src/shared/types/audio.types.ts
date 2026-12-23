export type MythosLevel = 1 | 2 | 3

export type SanityThreshold = 'normal' | 'stressed' | 'broken' | 'abyss'

export interface AudioBus {
  ambientBus: GainNode
  sfxBus: GainNode
  voiceBus: GainNode
  madnessBus: GainNode
  masterOutput: GainNode
}

export interface VoiceParams {
  pitchShift: number
  reverbAmount: number
  distortion: number
  echoDelay: number
  bubbleRate?: number
}

export interface VoicePreset {
  id: string
  name: string
  params: VoiceParams
}
