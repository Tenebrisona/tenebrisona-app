import { createLimiter } from './limiter'
import { assetUrl } from '../shared/local-audio'
import type { AudioBus } from '../shared/types/audio.types'

export type BusName = Exclude<keyof AudioBus, 'masterOutput'>

export interface MonitorOptions {
  /** Null, or the same as the table, for no monitor. */
  sinkId: string | null
  /** From 0 to 1. The general volume is only for the table. */
  volume: number
  hearsLiveVoice: boolean
}

/** The nodes of an output besides the table. They exist only while something hears it. */
interface Branch {
  master: GainNode
  liveVoice: GainNode
  limiter: { input: AudioNode; output: AudioNode }
}

/** While the Keeper has headphones of their own. */
interface Monitor extends Branch {
  sinkId: string
  stream: MediaStreamAudioDestinationNode
  element: HTMLAudioElement
  /** The element is in its device. Before that, it would play in the default one. */
  isReady: boolean
}

export interface BroadcastOptions {
  /** From 0 to 1. The general volume is only for the table. */
  volume: number
  includesLiveVoice: boolean
  /** Nothing comes out of the device of the table. The monitor stays. */
  mutesTable: boolean
}

/** Not in the types of the DOM yet. */
type SinkContext = AudioContext & { setSinkId?: (sinkId: string) => Promise<void> }

/** How long `playTone` takes. */
export const TONE_SECONDS = 0.5
const TONE_LEVEL = 0.2
/** Time constant of a change of volume. */
const VOLUME_SECONDS = 0.02

/**
 * Who listens is in the middle, looking ahead: x > 0 is the right, y > 0 is above and z > 0 is behind.
 * It never moves. The sounds do.
 */
function faceForward(listener: AudioListener | undefined): void {
  if (!listener) return
  if (!('forwardX' in listener)) {
    const old = listener as AudioListener
    old.setPosition?.(0, 0, 0)
    old.setOrientation?.(0, 0, -1, 0, 1, 0)
    return
  }
  const place = { positionX: 0, positionY: 0, positionZ: 0, forwardX: 0, forwardY: 0, forwardZ: -1, upX: 0, upY: 1, upZ: 0 } as const
  for (const [name, value] of Object.entries(place)) listener[name as keyof typeof place].value = value
}

/**
 * AudioEngine — singleton that owns the single Web Audio API AudioContext
 * and the master bus hierarchy. All other core modules connect to this bus.
 *
 * Signal graph:
 *   sources → GainNode (track) → Submix (music, ambience, effects)
 *                                        ↓
 *                       ambientBus / sfxBus / voiceBus / madnessBus
 *                                        ↓
 *                                inserted effects, in series
 *                                        ↓
 *                                     busTail ─────────────────────┐
 *                                        ↓                         │
 *   live microphone → liveVoiceInput → masterOutput (general volume)
 *                           │            ↓                         │
 *                           │    limiter → destination: the table  │
 *                           ↓                                      ↓
 *                     liveVoice (0 or 1) ──────────→ monitor master (its own volume)
 *                                                                  ↓
 *                       limiter → MediaStream → <audio>: the headphones of the Keeper
 *
 * While the bot is in a call of Discord there is one more branch, as the one of the monitor: the busTail and
 * the live voice (0 or 1) → broadcast master → limiter → what DiscordTap connects. The general volume does not
 * reach it, and `tableGate`, after the limiter of the table, can silence the table alone.
 *
 * The right side exists only with a monitor in another device. The live voice has an input
 * of its own because the Keeper, hearing themselves late in the headphones, could not speak.
 * What is inserted in the voiceBus does not reach it: today, nothing is.
 */
class AudioEngineClass {
  private static instance: AudioEngineClass
  ctx: AudioContext
  bus: AudioBus
  /** Only for the microphone while it is live. Recorded voices go to the voiceBus. */
  readonly liveVoiceInput: GainNode
  /** What reaches the speakers, for measurements. */
  readonly output: AudioNode
  private busTail: Record<BusName, AudioNode>
  /** The last one asked for. */
  private tableSinkId = ''
  private tableChange: Promise<void> = Promise.resolve()
  private monitor: Monitor | null = null
  private broadcast: Branch | null = null
  private readonly tableGate: GainNode

  private constructor() {
    this.ctx = new AudioContext()

    faceForward(this.ctx.listener)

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
    this.liveVoiceInput = make()
    this.liveVoiceInput.connect(masterOutput)
    const limiter = createLimiter(this.ctx)
    masterOutput.connect(limiter.input)
    this.tableGate = make()
    limiter.output.connect(this.tableGate).connect(this.ctx.destination)
    this.output = this.tableGate

    this.bus = { ambientBus, sfxBus, voiceBus, madnessBus, masterOutput }
    this.busTail = { ambientBus, sfxBus, voiceBus, madnessBus }

    // Chromium puts a filter without input to sleep and loses the ramps of that time:
    // Sanity lost in silence would leave the next loop clean. This silent source keeps every effect awake.
    const awake = new ConstantSourceNode(this.ctx, { offset: 0 })
    for (const bus of [...Object.values(this.busTail), this.liveVoiceInput]) awake.connect(bus)
    awake.start()
  }

  static getInstance(): AudioEngineClass {
    if (!AudioEngineClass.instance) {
      AudioEngineClass.instance = new AudioEngineClass()
    }
    return AudioEngineClass.instance
  }

  async resume(): Promise<void> {
    if (this.monitor?.isReady) void this.playMonitor(this.monitor)
    if (this.ctx.state === 'suspended') {
      await this.ctx.resume()
    }
  }

  /** From 0 to 1, for everything the table hears. */
  setMasterVolume(volume: number): void {
    this.glide(this.bus.masterOutput.gain, volume)
  }

  /**
   * The device of the table, or '' for the default of the system. One change at a time,
   * and only the last one asked for matters. It rejects if the device cannot be used:
   * the sound stays where it was.
   */
  setTableSink(sinkId: string): Promise<void> {
    if (sinkId === this.tableSinkId) return this.tableChange
    this.tableSinkId = sinkId
    if (this.monitor?.sinkId === sinkId) this.unmountMonitor()
    const change = async () => {
      if (sinkId !== this.tableSinkId) return
      await (this.ctx as SinkContext).setSinkId?.(sinkId)
      // Losing its device may have stopped the clock
      if (this.ctx.state === 'suspended') void this.resume()
    }
    this.tableChange = this.tableChange.then(change, change)
    return this.tableChange
  }

  /**
   * The headphones of the Keeper. Without a device of its own, nothing of it exists.
   * The last call wins. It rejects if the device cannot be used, and then there is no monitor.
   */
  async setMonitor({ sinkId, volume, hearsLiveVoice }: MonitorOptions): Promise<void> {
    const wanted = sinkId === this.tableSinkId ? null : sinkId
    const liveLevel = hearsLiveVoice ? 1 : 0
    if (this.monitor && this.monitor.sinkId === wanted) {
      this.glide(this.monitor.master.gain, volume)
      this.glide(this.monitor.liveVoice.gain, liveLevel)
      if (this.monitor.isReady) await this.playMonitor(this.monitor)
      return
    }
    this.unmountMonitor()
    if (wanted === null) return
    const monitor = this.mountMonitor(wanted, volume, liveLevel)
    try {
      await monitor.element.setSinkId(wanted)
    } catch (error) {
      // Another one was asked for meanwhile, and this one no longer matters
      if (this.monitor !== monitor) return
      this.unmountMonitor()
      throw error
    }
    if (this.monitor !== monitor) return
    monitor.isReady = true
    await this.playMonitor(monitor)
  }

  get hasMonitor(): boolean {
    return this.monitor !== null
  }

  /**
   * One more output, for who sends the sound somewhere else. Returns its last node, the same one until null
   * takes the branch away. Then the table is heard again, whatever the reason was.
   */
  setBroadcast(options: BroadcastOptions | null): AudioNode | null {
    this.glide(this.tableGate.gain, options?.mutesTable ? 0 : 1)
    if (!options) {
      this.unmountBroadcast()
      return null
    }
    const liveLevel = options.includesLiveVoice ? 1 : 0
    if (this.broadcast) {
      this.glide(this.broadcast.master.gain, options.volume)
      this.glide(this.broadcast.liveVoice.gain, liveLevel)
    } else {
      this.broadcast = this.branch(options.volume, liveLevel)
    }
    return this.broadcast.limiter.output
  }

  /** A soft tone in only one of the two outputs, to tell them apart. `at` is a time of the context. */
  playTone(output: 'table' | 'monitor', frequency: number, at = this.currentTime): void {
    const to = output === 'table' ? this.bus.masterOutput : this.monitor?.master
    if (!to) return
    const tone = new OscillatorNode(this.ctx, { frequency })
    const envelope = new GainNode(this.ctx, { gain: 0 })
    envelope.gain.setValueAtTime(0, at)
    envelope.gain.linearRampToValueAtTime(TONE_LEVEL, at + 0.05)
    envelope.gain.linearRampToValueAtTime(0, at + TONE_SECONDS)
    tone.connect(envelope).connect(to)
    tone.onended = () => {
      tone.disconnect()
      envelope.disconnect()
    }
    tone.start(at)
    tone.stop(at + TONE_SECONDS)
  }

  /**
   * Adds an effect at the end of a bus, replacing its direct path to the outputs.
   * An effect with several nodes gives the first and the last one.
   */
  insertEffect(busName: BusName, input: AudioNode, output = input): void {
    const tail = this.busTail[busName]
    for (const to of this.outputsOfBuses) {
      tail.disconnect(to)
      output.connect(to)
    }
    tail.connect(input)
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

  /** Where the end of each bus is connected now. */
  private get outputsOfBuses(): AudioNode[] {
    return [this.bus.masterOutput, ...[this.monitor, this.broadcast].flatMap((branch) => (branch ? [branch.master] : []))]
  }

  private glide(gain: AudioParam, value: number): void {
    gain.cancelScheduledValues(this.currentTime)
    gain.setTargetAtTime(value, this.currentTime, VOLUME_SECONDS)
  }

  /** Every bus and the live microphone, with a volume and a limiter that nobody else uses. */
  private branch(volume: number, liveLevel: number): Branch {
    const { ctx } = this
    const master = new GainNode(ctx, { gain: volume })
    const liveVoice = new GainNode(ctx, { gain: liveLevel })
    const limiter = createLimiter(ctx)
    for (const tail of Object.values(this.busTail)) tail.connect(master)
    this.liveVoiceInput.connect(liveVoice).connect(master)
    master.connect(limiter.input)
    return { master, liveVoice, limiter }
  }

  private cutBranch({ master, liveVoice, limiter }: Branch): void {
    for (const tail of Object.values(this.busTail)) tail.disconnect(master)
    this.liveVoiceInput.disconnect(liveVoice)
    liveVoice.disconnect()
    master.disconnect()
    limiter.output.disconnect()
  }

  private unmountBroadcast(): void {
    if (!this.broadcast) return
    const branch = this.broadcast
    this.broadcast = null
    this.cutBranch(branch)
  }

  private mountMonitor(sinkId: string, volume: number, liveLevel: number): Monitor {
    const branch = this.branch(volume, liveLevel)
    const stream = new MediaStreamAudioDestinationNode(this.ctx)
    const element = new Audio()
    element.srcObject = stream.stream
    branch.limiter.output.connect(stream)
    this.monitor = { ...branch, sinkId, stream, element, isReady: false }
    return this.monitor
  }

  private unmountMonitor(): void {
    if (!this.monitor) return
    const { stream, element, ...branch } = this.monitor
    this.monitor = null
    this.cutBranch(branch)
    element.pause()
    element.srcObject = null
    stream.stream.getTracks().forEach((track) => track.stop())
  }

  /** Refused before the first gesture, or cut by the end of the monitor: the next `resume` tries again. */
  private async playMonitor({ element }: Monitor): Promise<void> {
    if (!element.paused) return
    try {
      await element.play()
    } catch (error) {
      console.warn('[AudioEngine] the monitor is waiting to play', error)
    }
  }
}

export const AudioEngine = AudioEngineClass.getInstance()
