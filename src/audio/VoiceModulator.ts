import { AudioEngine } from './AudioEngine'
import { VoiceDucking } from './VoiceDucking'
import { RELEASE_SECONDS, createVoiceChain } from './voice-chain'
import type { VoiceChain } from './voice-chain'
import { turnKnob, VOICE_PRESETS } from './voice-presets'
import type { VoiceKnobId, VoiceParams, VoicePreset } from '../shared/types/audio.types'

/**
 * The voice goes live to the speakers, so the processing made for calls is off:
 * - echoCancellation takes the voice itself for an echo, since it plays at the
 *   same time, and cuts it;
 * - noiseSuppression removes breaths and whispers;
 * - autoGainControl raises the volume in the pauses, and that starts feedback.
 * Each of them also adds latency.
 */
const MICROPHONE: MediaTrackConstraints = {
  echoCancellation: false,
  noiseSuppression: false,
  autoGainControl: false,
  channelCount: 1
}

export interface VoiceState {
  /** What the microphone is really doing, except that 'off' comes before the short fade that closes it. */
  mic: 'off' | 'starting' | 'on' | 'failed'
  preset: VoicePreset
  /** What is heard: the preset with the knobs turned since it was chosen. */
  params: VoiceParams
}

/** Samples that the meter reads: 43 ms at 48 kHz. */
const METER_SIZE = 2048

/** The one capture of the microphone, from the request until its tracks stop. */
interface Capture {
  stream: MediaStream | null
  source: MediaStreamAudioSourceNode | null
  chain: VoiceChain | null
  meter: AnalyserNode | null
  /** Aborted when the capture is released, to let go of its tracks. */
  released: AbortController
}

/**
 * VoiceModulator — the only owner of the Keeper's microphone. Screens show its
 * state and never keep one of their own, so a hidden panel cannot leave the
 * microphone open or open it twice.
 *
 * Chain: microphone → voice chain → voiceBus. The chain lives as long as the
 * capture, so a closed microphone leaves nothing running.
 */
class VoiceModulatorClass {
  private static instance: VoiceModulatorClass
  private capture: Capture | null = null
  private state: VoiceState = { mic: 'off', preset: VOICE_PRESETS[0], params: VOICE_PRESETS[0].params }
  private listeners = new Set<() => void>()
  private volume = 1
  private readonly samples = new Float32Array(METER_SIZE)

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
    const capture: Capture = { stream: null, source: null, chain: null, meter: null, released: new AbortController() }
    this.capture = capture
    this.update({ mic: 'starting' })
    try {
      await AudioEngine.resume()
      if (this.capture !== capture) return
      const stream = await navigator.mediaDevices.getUserMedia({ audio: MICROPHONE, video: false })
      capture.stream = stream
      if (this.capture !== capture) {
        // Stopped while the system was opening it
        release(capture)
        return
      }
      for (const track of stream.getTracks()) {
        // The device was unplugged or taken by the system. Chromium never frees a microphone node,
        // nor its tracks: a listener left on one would keep the whole voice chain in memory
        track.addEventListener('ended', () => {
          if (this.capture === capture) this.close('failed')
        }, { signal: capture.released.signal })
      }
      capture.source = AudioEngine.ctx.createMediaStreamSource(stream)
      capture.chain = createVoiceChain(AudioEngine.ctx, this.state.params, this.volume)
      capture.meter = new AnalyserNode(AudioEngine.ctx, { fftSize: METER_SIZE })
      capture.source.connect(capture.meter)
      VoiceDucking.listen(capture.source)
      capture.source.connect(capture.chain.input)
      capture.chain.output.connect(AudioEngine.bus.voiceBus)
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

  /** The same for every voice. 1 is the level of the music. */
  setVolume(volume: number): void {
    this.volume = volume
    this.capture?.chain?.setVolume(volume)
  }

  /** What the microphone gives now, before any change, in dB below full scale. -Infinity when closed or silent. */
  readInputDb(): number {
    const meter = this.capture?.meter
    if (!meter) return -Infinity
    meter.getFloatTimeDomainData(this.samples)
    return 10 * Math.log10(this.samples.reduce((sum, x) => sum + x * x, 0) / METER_SIZE)
  }

  /** Also puts the knobs back where the preset has them. */
  applyPreset(presetId: string): void {
    const preset = VOICE_PRESETS.find((p) => p.id === presetId)
    if (!preset) return
    this.capture?.chain?.apply(preset.params)
    this.update({ preset, params: preset.params })
  }

  /** Changes the current voice, never the preset. */
  setKnob(id: VoiceKnobId, value: number): void {
    const params = turnKnob(this.state.params, id, value)
    if (params === this.state.params) return
    this.capture?.chain?.apply(params)
    this.update({ params })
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
}

/** One render block of the system, which can delay the start of the fade. */
const FADE_MARGIN_MS = 10

/**
 * Fades the voice out, then closes the microphone. It touches only this capture,
 * so another one can be opened meanwhile. The wait is a timer because the audio
 * clock can be stopped, and the microphone must close anyway.
 */
function release({ stream, source, chain, released }: Capture): void {
  released.abort()
  VoiceDucking.stopListening()
  const closeMicrophone = () => {
    stream?.getTracks().forEach((track) => track.stop())
    source?.disconnect()
  }
  if (!chain) {
    closeMicrophone()
    return
  }
  try {
    chain.close()
  } catch (error) {
    console.error('[VoiceModulator]', error)
    closeMicrophone()
    chain.output.disconnect()
    return
  }
  setTimeout(closeMicrophone, RELEASE_SECONDS * 1000 + FADE_MARGIN_MS)
}

export const VoiceModulator = VoiceModulatorClass.getInstance()
