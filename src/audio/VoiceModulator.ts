import { AudioEngine } from './AudioEngine'
import { useAudioDevicesStore } from './audio-devices.store'
import { VoiceDucking } from './VoiceDucking'
import { RELEASE_SECONDS, createVoiceChain } from './voice-chain'
import type { VoiceChain } from './voice-chain'
import { createLoudnessMeter, levelOf, measureVoice } from './voice-loudness'
import { cleanVoice, customVoiceId, toVoice, turnKnob, VOICE_PRESETS } from './voice-presets'
import type { ChainParams, KnobId, Voice } from './voice-presets'
import { recordTake } from './voice-take'
import type { TakeRecorder } from './voice-take'
import type { CustomVoicePreset } from '../shared/voice-presets'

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
  preset: Voice
  /** The preset with the knobs turned since it was chosen. */
  current: Voice
  take: TakeState
  /** The recording repeats without the effects, to compare. The microphone always has them. */
  isTakeClean: boolean
}

/** A few seconds of the Keeper's voice, only in memory, to try the voices with the microphone closed. */
export type TakeState = 'none' | 'recording' | 'preparing' | 'playing' | 'stopped' | 'silent' | 'failed'

/** Samples that the meter reads: 43 ms at 48 kHz. */
const METER_SIZE = 2048

/** The one capture of the microphone, from the request until its tracks stop. */
interface Capture {
  stream: MediaStream | null
  source: MediaStreamAudioSourceNode | null
  chain: VoiceChain | null
  meter: AnalyserNode | null
  recorder: TakeRecorder | null
  /** Aborted when the capture is released, to let go of its tracks. */
  released: AbortController
}

/** The recording that repeats through a chain of its own. */
interface Playback {
  source: AudioBufferSourceNode
  chain: VoiceChain
}

const NATIVE: readonly Voice[] = VOICE_PRESETS

/**
 * VoiceModulator — the only owner of the Keeper's microphone. Screens show its
 * state and never keep one of their own, so a hidden panel cannot leave the
 * microphone open or open it twice.
 *
 * Chain: microphone → voice chain → liveVoiceInput. The chain lives as long as the
 * capture, so a closed microphone leaves nothing running. Another microphone chosen
 * while one is open is used the next time it opens: changing it in the middle of a
 * line would cut the voice.
 *
 * The voice studio also records a few seconds and repeats them through the same
 * kind of chain, into the voiceBus. The microphone and the recording are never heard together.
 */
class VoiceModulatorClass {
  private static instance: VoiceModulatorClass
  private capture: Capture | null = null
  private state: VoiceState = { mic: 'off', preset: NATIVE[0], current: NATIVE[0], take: 'none', isTakeClean: false }
  private customVoices: readonly CustomVoicePreset[] = []
  /** What the studio is trying. It leaves the choice of the session alone. */
  private audition: Voice | null = null
  private take: AudioBuffer | null = null
  private playback: Playback | null = null
  private loudness: { chain: VoiceChain; read: () => number } | null = null
  /** Of the last voice, while the level of a new one is being measured. */
  private level = 1
  private isMeasuring = false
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
    this.stopPlayback()
    const capture = await this.open()
    if (!capture?.source) return
    try {
      const { ctx, liveVoiceInput } = AudioEngine
      capture.chain = createVoiceChain(ctx, this.heardParams(), this.volume)
      VoiceDucking.listen(capture.source)
      capture.source.connect(capture.chain.input)
      capture.chain.output.connect(liveVoiceInput)
      this.update({ mic: 'on' })
    } catch (error) {
      this.fail(capture, error)
    }
  }

  /** Closes the microphone and stops the recording that repeats, but keeps it. */
  stop(): void {
    this.stopPlayback()
    if (this.capture) this.close('off')
    else if (this.state.mic !== 'off') this.update({ mic: 'off' })
  }

  /**
   * Opens the microphone without a sound in the speakers, closes it after a few
   * seconds or at finishTake, and repeats what it heard. The music does not go
   * down: nobody is speaking to the table.
   */
  async recordTake(): Promise<void> {
    this.stop()
    this.discardTake()
    const capture = await this.open()
    if (!capture?.stream) return
    try {
      const recorder = recordTake(AudioEngine.ctx, capture.stream)
      capture.recorder = recorder
      this.update({ mic: 'on', take: 'recording' })
      // The level of the clean voice is ready when it is asked for
      void this.measure()
      await recorder.finished
      if (this.capture !== capture) return
      this.capture = null
      release(capture)
      this.update({ mic: 'off', take: 'preparing' })
      const take = await recorder.read()
      // Discarded while it was being read
      if (this.state.take !== 'preparing') return
      this.take = take
      this.update({ take: take ? 'stopped' : 'silent' })
      // The microphone may have been opened again meanwhile, and then this waits
      this.playTake()
    } catch (error) {
      if (this.capture === capture) this.fail(capture, error)
      else console.error('[VoiceModulator]', error)
      if (this.state.take !== 'none' || this.state.mic === 'failed') this.update({ take: 'failed' })
    }
  }

  /** Before the time is over. */
  finishTake(): void {
    this.capture?.recorder?.finish()
  }

  playTake(): void {
    if (!this.take || this.capture || this.playback) return
    const { ctx, bus } = AudioEngine
    const chain = createVoiceChain(ctx, this.heardParams(), this.volume)
    const source = new AudioBufferSourceNode(ctx, { buffer: this.take, loop: true })
    source.connect(chain.input)
    chain.output.connect(bus.voiceBus)
    source.start()
    this.playback = { source, chain }
    this.update({ take: 'playing' })
  }

  stopTake(): void {
    this.stopPlayback()
  }

  /** Goes on from the same place: the chain that is playing glides from one to the other. */
  setTakeClean(isTakeClean: boolean): void {
    if (this.state.isTakeClean === isTakeClean) return
    this.update({ isTakeClean })
    this.applyVoice()
  }

  /** Leaves nothing of it in memory. */
  discardTake(): void {
    this.stopPlayback()
    if (this.capture?.recorder) this.close('off')
    this.take = null
    if (this.state.take !== 'none' || this.state.isTakeClean) this.update({ take: 'none', isTakeClean: false })
  }

  /** The same for every voice. 1 is the level of the music. */
  setVolume(volume: number): void {
    this.volume = volume
    this.chain?.setVolume(volume)
  }

  /** What the microphone gives now, before any change, in dB below full scale. -Infinity when closed or silent. */
  readInputDb(): number {
    const meter = this.capture?.meter
    if (!meter) return -Infinity
    meter.getFloatTimeDomainData(this.samples)
    return 10 * Math.log10(this.samples.reduce((sum, x) => sum + x * x, 0) / METER_SIZE)
  }

  /** How loud the transformed voice is now, before its volume, in LUFS. -Infinity when nothing is heard. */
  readOutputLufs(): number {
    const { chain } = this
    if (!chain) return -Infinity
    if (this.loudness?.chain !== chain) this.loudness = { chain, read: createLoudnessMeter(AudioEngine.ctx, chain.tap) }
    return this.loudness.read()
  }

  /** The voices that the Keeper created, each time they change. One in use that is gone gives its place to a native voice. */
  setCustomVoices(voices: readonly CustomVoicePreset[]): void {
    this.customVoices = voices
    void this.measure()
    const { preset } = this.state
    if (!preset.custom) return
    const saved = this.findVoice(preset.id) ?? NATIVE[0]
    if (isSameSetup(saved, preset)) return
    this.update({ preset: saved, current: saved })
    this.applyVoice()
  }

  /** Heard in the place of the chosen voice, until null. */
  audit(voice: Voice | null): void {
    this.audition = voice
    this.applyVoice()
  }

  /** Also puts the knobs back where the preset has them. */
  applyPreset(presetId: string): void {
    const preset = this.findVoice(presetId)
    if (!preset) return
    this.update({ preset, current: preset })
    this.applyVoice()
  }

  /** Changes the current voice, never the preset. */
  setKnob(id: KnobId, value: number): void {
    const current = turnKnob(this.state.current, id, value)
    if (current === this.state.current) return
    this.update({ current })
    this.applyVoice()
  }

  private findVoice(id: string): Voice | undefined {
    const custom = this.customVoices.find((voice) => customVoiceId(voice.id) === id)
    return custom ? toVoice(id, custom) : NATIVE.find((voice) => voice.id === id)
  }

  /** The one that is heard, of the microphone or of the recording. */
  private get chain(): VoiceChain | null {
    return this.capture?.chain ?? this.playback?.chain ?? null
  }

  private get heard(): Voice {
    const voice = this.audition ?? this.state.current
    return this.state.isTakeClean && !this.capture ? cleanVoice(voice) : voice
  }

  private applyVoice(): void {
    // Also with nothing open: the level is ready when the microphone opens
    const params = this.heardParams()
    this.chain?.apply(params)
  }

  /** With the level that takes the voice to its target. A new one keeps the last level until it is measured. */
  private heardParams(): ChainParams {
    const level = levelOf(this.heard)
    if (level === null) void this.measure()
    else this.level = level
    return { ...this.heard.params, level: this.level }
  }

  /**
   * One at a time: while a slider moves, only where it rests matters. Then come the
   * other voices of the Keeper, so that choosing one starts at its own level.
   */
  private async measure(): Promise<void> {
    if (this.isMeasuring) return
    this.isMeasuring = true
    const measureHeard = async () => {
      if (levelOf(this.heard) !== null) return
      while (levelOf(this.heard) === null) await measureVoice(this.heard)
      this.applyVoice()
    }
    try {
      await measureHeard()
      const clean = cleanVoice(this.heard)
      if (this.state.take !== 'none' && levelOf(clean) === null) await measureVoice(clean)
      for (const { id } of this.customVoices) {
        const voice = this.findVoice(customVoiceId(id))
        if (voice && levelOf(voice) === null) await measureVoice(voice)
        await measureHeard()
      }
    } catch (error) {
      console.error('[VoiceModulator]', error)
    } finally {
      this.isMeasuring = false
    }
  }

  /** Null if it was stopped, or could not be opened. */
  private async open(): Promise<Capture | null> {
    const capture: Capture = {
      stream: null, source: null, chain: null, meter: null, recorder: null, released: new AbortController()
    }
    this.capture = capture
    this.update({ mic: 'starting' })
    try {
      await AudioEngine.resume()
      if (this.capture !== capture) return null
      const stream = await requestMicrophone(() => this.capture === capture)
      capture.stream = stream
      if (this.capture !== capture) {
        // Stopped while the system was opening it
        release(capture)
        return null
      }
      for (const track of stream.getTracks()) {
        // The device was unplugged or taken by the system. Chromium never frees a microphone node,
        // nor its tracks: a listener left on one would keep the whole voice chain in memory
        track.addEventListener('ended', () => {
          if (this.capture === capture) this.close('failed')
        }, { signal: capture.released.signal })
      }
      capture.source = AudioEngine.ctx.createMediaStreamSource(stream)
      capture.meter = new AnalyserNode(AudioEngine.ctx, { fftSize: METER_SIZE })
      capture.source.connect(capture.meter)
      return capture
    } catch (error) {
      this.fail(capture, error)
      return null
    }
  }

  private fail(capture: Capture, error: unknown): void {
    console.error('[VoiceModulator]', error)
    if (this.capture === capture) this.close('failed')
  }

  private stopPlayback(): void {
    if (!this.playback) return
    const { source, chain } = this.playback
    this.playback = null
    this.loudness = null
    chain.close()
    source.onended = () => source.disconnect()
    source.stop(AudioEngine.currentTime + RELEASE_SECONDS)
    this.update({ take: 'stopped' })
  }

  private close(mic: 'off' | 'failed'): void {
    if (this.capture) release(this.capture)
    this.capture = null
    this.loudness = null
    this.update(this.state.take === 'recording' ? { mic, take: 'none' } : { mic })
  }

  private update(change: Partial<VoiceState>): void {
    this.state = { ...this.state, ...change }
    this.listeners.forEach((listener) => listener())
  }
}

/** Beyond the parameters: the name and the knobs of the panel, and the level. */
const isSameSetup = (a: Voice, b: Voice): boolean => JSON.stringify(a.custom) === JSON.stringify(b.custom)

const requestStream = (audio: MediaTrackConstraints) => navigator.mediaDevices.getUserMedia({ audio, video: false })

/** The device is not there, unlike a refusal or a device in use. */
const isDeviceGone = (error: unknown): boolean =>
  ['OverconstrainedError', 'NotFoundError'].includes((error as { name?: string } | null)?.name ?? '')

/** The chosen microphone or, when it is gone, the default of the system: a scene does not wait for a cable. */
async function requestMicrophone(isWanted: () => boolean): Promise<MediaStream> {
  const { micDeviceId } = useAudioDevicesStore.getState()
  if (micDeviceId === '') return requestStream(MICROPHONE)
  const setLost = (isMicLost: boolean) => {
    // Another one may have been chosen while the system was opening this one
    if (useAudioDevicesStore.getState().micDeviceId === micDeviceId) useAudioDevicesStore.setState({ isMicLost })
  }
  try {
    const stream = await requestStream({ ...MICROPHONE, deviceId: { exact: micDeviceId } })
    setLost(false)
    return stream
  } catch (error) {
    if (!isDeviceGone(error) || !isWanted()) throw error
    setLost(true)
    return requestStream(MICROPHONE)
  }
}

/** One render block of the system, which can delay the start of the fade. */
const FADE_MARGIN_MS = 10

/**
 * Fades the voice out, then closes the microphone. It touches only this capture,
 * so another one can be opened meanwhile. The wait is a timer because the audio
 * clock can be stopped, and the microphone must close anyway.
 */
function release({ stream, source, chain, recorder, released }: Capture): void {
  released.abort()
  recorder?.finish()
  if (chain) VoiceDucking.stopListening()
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
