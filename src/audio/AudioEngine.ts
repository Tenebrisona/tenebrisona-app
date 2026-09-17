import { createLimiter } from './limiter'
import { assetUrl } from '../shared/local-audio'
import type { AudioBus } from '../shared/types/audio.types'

export type BusName = Exclude<keyof AudioBus, 'masterOutput'>

/**
 * AudioEngine — singleton that owns the single Web Audio API AudioContext
 * and the master bus hierarchy. All other core modules connect to this bus.
 *
 * Signal graph:
 *   sources → GainNode (track) → ambientBus / sfxBus / voiceBus / madnessBus
 *                                        ↓
 *                                inserted effects, in series
 *                                        ↓
 *                                   masterOutput (general volume)
 *                                        ↓
 *                                limiter → destination
 */
class AudioEngineClass {
  private static instance: AudioEngineClass
  ctx: AudioContext
  bus: AudioBus
  /** What reaches the speakers, for measurements. */
  readonly output: AudioNode
  private busTail: Record<BusName, AudioNode>

  private constructor() {
    this.ctx = new AudioContext()

    const make = () => this.ctx.createGain()

    const ambientBus = make()
    const sfxBus = make()
    const voiceBus = make()
    const madnessBus = make()
    const masterOutput = make()

    ambientBus.connect(masterOutput)
    sfxBus.connect(masterOutput)
    voiceBus.connect(masterOutput)
    madnessBus.connect(masterOutput)
    const limiter = createLimiter(this.ctx)
    masterOutput.connect(limiter.input)
    limiter.output.connect(this.ctx.destination)
    this.output = limiter.output

    this.bus = { ambientBus, sfxBus, voiceBus, madnessBus, masterOutput }
    this.busTail = { ambientBus, sfxBus, voiceBus, madnessBus }

    // Chromium puts a filter without input to sleep and loses the ramps of that time:
    // Sanity lost in silence would leave the next loop clean. This silent source keeps every effect awake.
    const awake = new ConstantSourceNode(this.ctx, { offset: 0 })
    for (const bus of Object.values(this.busTail)) awake.connect(bus)
    awake.start()
  }

  static getInstance(): AudioEngineClass {
    if (!AudioEngineClass.instance) {
      AudioEngineClass.instance = new AudioEngineClass()
    }
    return AudioEngineClass.instance
  }

  async resume(): Promise<void> {
    if (this.ctx.state === 'suspended') {
      await this.ctx.resume()
    }
  }

  /** From 0 to 1, for everything the app plays. */
  setMasterVolume(volume: number): void {
    const { gain } = this.bus.masterOutput
    gain.cancelScheduledValues(this.currentTime)
    gain.setTargetAtTime(volume, this.currentTime, 0.02)
  }

  /**
   * Adds an effect at the end of a bus, replacing its direct path to the master.
   * An effect with several nodes gives the first and the last one.
   */
  insertEffect(busName: BusName, input: AudioNode, output = input): void {
    const tail = this.busTail[busName]
    tail.disconnect(this.bus.masterOutput)
    tail.connect(input)
    output.connect(this.bus.masterOutput)
    this.busTail[busName] = output
  }

  decodeAsset(id: number): Promise<AudioBuffer> {
    return this.decode(assetUrl(id), `Asset ${id}`)
  }

  /** `name` is for the error. */
  async decode(url: string, name: string): Promise<AudioBuffer> {
    const response = await fetch(url)
    if (!response.ok) throw new Error(`${name} is not available (${response.status})`)
    const arrayBuffer = await response.arrayBuffer()
    return this.ctx.decodeAudioData(arrayBuffer)
  }

  createBufferSource(buffer: AudioBuffer): AudioBufferSourceNode {
    const source = this.ctx.createBufferSource()
    source.buffer = buffer
    return source
  }

  get currentTime(): number {
    return this.ctx.currentTime
  }
}

export const AudioEngine = AudioEngineClass.getInstance()
