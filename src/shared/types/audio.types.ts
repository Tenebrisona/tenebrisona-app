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
  /** In semitones; negative is deeper. */
  pitchShift: number
  /** Level of the echoes, from 0 to 1. It also makes them last longer. */
  reverbAmount: number
  /** From 0 to 1. */
  distortion: number
  /** Seconds between echoes, up to 1. */
  echoDelay: number
  /** From 0 (every echo in the center) to 1 (they cross from side to side). */
  echoSpread?: number
  /** Bubbles per second. Without it, the voice is out of the water. */
  bubbleRate?: number
  /** Gain that makes up for what the effects take, so that every voice is as loud as the others. */
  level?: number
}

export type VoiceKnobId = 'pitchShift' | 'reverbAmount' | 'bubbleRate'

export interface VoiceKnob {
  id: VoiceKnobId
  min: number
  max: number
  step: number
}

export interface VoicePreset {
  id: string
  name: string
  params: VoiceParams
}
