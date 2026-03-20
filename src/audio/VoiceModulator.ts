import { AudioEngine } from './AudioEngine'
import type { VoiceParams, VoicePreset } from '../shared/types/audio.types'

export const VOICE_PRESETS: readonly VoicePreset[] = [
  {
    id: 'deep-one',
    name: 'Profundo',
    params: { pitchShift: -8, reverbAmount: 0.7, distortion: 0.3, echoDelay: 0.12, bubbleRate: 4 }
  },
  {
    id: 'nyarlathotep',
    name: 'Nyarlathotep',
    params: { pitchShift: -4, reverbAmount: 0.95, distortion: 0.6, echoDelay: 0.3 }
  },
  {
    id: 'cultist',
    name: 'Cultista',
    params: { pitchShift: -2, reverbAmount: 0.3, distortion: 0.15, echoDelay: 0.05 }
  },
  {
    id: 'shoggoth',
    name: 'Shoggoth',
    params: { pitchShift: -12, reverbAmount: 0.8, distortion: 0.9, echoDelay: 0.2, bubbleRate: 2 }
  }
]

export interface VoiceState {
  /** Always what the microphone is really doing. */
  mic: 'off' | 'starting' | 'on' | 'failed'
  preset: VoicePreset
}

/** The one capture of the microphone, from the request until its tracks stop. */
interface Capture {
  stream: MediaStream | null
  source: MediaStreamAudioSourceNode | null
}

/**
 * VoiceModulator — the only owner of the Keeper's microphone. Screens show its
 * state and never keep one of their own, so a hidden panel cannot leave the
 * microphone open or open it twice.
 *
 * Chain: microphone → distortion → voiceBus, and → delay → voiceBus
 */
class VoiceModulatorClass {
  private static instance: VoiceModulatorClass
  private capture: Capture | null = null
  private state: VoiceState = { mic: 'off', preset: VOICE_PRESETS[0] }
  private listeners = new Set<() => void>()
  private distortionNode: WaveShaperNode
  private delayNode: DelayNode
  private reverbGain: GainNode

  private constructor() {
    const ctx = AudioEngine.ctx
    this.distortionNode = ctx.createWaveShaper()
    this.delayNode = ctx.createDelay(1.0)
    this.reverbGain = ctx.createGain()

    this.delayNode.connect(this.reverbGain)
    this.reverbGain.connect(AudioEngine.bus.voiceBus)
    this.distortionNode.connect(AudioEngine.bus.voiceBus)
    this.distortionNode.connect(this.delayNode)
    this.applyParams(this.state.preset.params)
  }

  static getInstance(): VoiceModulatorClass {
    if (!VoiceModulatorClass.instance) {
      VoiceModulatorClass.instance = new VoiceModulatorClass()
    }
    return VoiceModulatorClass.instance
  }

  subscribe = (listener: () => void): (() => void) => {
    this.listeners.add(listener)
    return () => this.listeners.delete(listener)
  }

  getState = (): VoiceState => this.state

  /** Does nothing if the microphone is already open or opening. */
  async start(): Promise<void> {
    if (this.capture) return
    const capture: Capture = { stream: null, source: null }
    this.capture = capture
    this.update({ mic: 'starting' })
    try {
      await AudioEngine.resume()
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true, video: false })
      capture.stream = stream
      if (this.capture !== capture) {
        // Stopped while the system was opening it
        release(capture)
        return
      }
      for (const track of stream.getTracks()) {
        // The device was unplugged or taken by the system
        track.addEventListener('ended', () => {
          if (this.capture === capture) this.close('failed')
        })
      }
      capture.source = AudioEngine.ctx.createMediaStreamSource(stream)
      capture.source.connect(this.distortionNode)
      this.update({ mic: 'on' })
    } catch (error) {
      console.error('[VoiceModulator]', error)
      if (this.capture === capture) this.close('failed')
    }
  }

  stop(): void {
    if (this.capture) this.close('off')
    else if (this.state.mic !== 'off') this.update({ mic: 'off' })
  }

  applyPreset(presetId: string): void {
    const preset = VOICE_PRESETS.find((p) => p.id === presetId)
    if (!preset) return
    this.applyParams(preset.params)
    this.update({ preset })
  }

  private close(mic: 'off' | 'failed'): void {
    if (this.capture) release(this.capture)
    this.capture = null
    this.update({ mic })
  }

  private update(change: Partial<VoiceState>): void {
    this.state = { ...this.state, ...change }
    this.listeners.forEach((listener) => listener())
  }

  private applyParams(params: VoiceParams): void {
    const now = AudioEngine.currentTime
    this.distortionNode.curve = makeDistortionCurve(params.distortion * 400)
    this.delayNode.delayTime.setTargetAtTime(params.echoDelay, now, 0.05)
    this.reverbGain.gain.setTargetAtTime(params.reverbAmount, now, 0.05)
  }
}

function release({ stream, source }: Capture): void {
  source?.disconnect()
  stream?.getTracks().forEach((track) => track.stop())
}

function makeDistortionCurve(amount: number): Float32Array<ArrayBuffer> {
  // An odd count has a point exactly at zero: without it, silence comes out as a constant level
  const samples = 257
  const curve = new Float32Array(samples)
  for (let i = 0; i < samples; i++) {
    const x = (i * 2) / (samples - 1) - 1
    curve[i] = ((Math.PI + amount) * x) / (Math.PI + amount * Math.abs(x))
  }
  return curve
}

export const VoiceModulator = VoiceModulatorClass.getInstance()
