/**
 * The part of the Web Audio API that this app uses, without any sound: which
 * nodes are connected, what each parameter is worth at a time, and which sources
 * are playing. The clock only moves with `advance`.
 *
 * Like the browser, it throws on wrong calls (a second start, a cable that does
 * not exist, an exponential ramp to zero), so those defects fail the tests.
 */

type ParamEvent =
  | { type: 'set' | 'linear' | 'exponential'; value: number; time: number }
  | { type: 'target'; value: number; time: number; constant: number }
  | { type: 'curve'; value: number; time: number; curve: Float32Array; duration: number }

/** When a curve ends. Nothing else may happen inside it. */
const endOf = (event: ParamEvent) => (event.type === 'curve' ? event.time + event.duration : event.time)

export class FakeParam {
  private readonly ctx: FakeAudioContext
  private events: ParamEvent[] = []
  /** Holds before the first event. */
  private base: number
  /** `value` is what the last rendered block used: events made now do not show until the clock moves. */
  private rendered: { time: number; value: number }

  constructor(ctx: FakeAudioContext, value: number) {
    this.ctx = ctx
    this.base = value
    this.rendered = { time: ctx.currentTime, value }
  }

  get value(): number {
    const time = this.ctx.currentTime
    if (this.rendered.time !== time) this.rendered = { time, value: this.at(time) }
    return this.rendered.value
  }

  set value(value: number) {
    this.setValueAtTime(value, this.ctx.currentTime)
    this.rendered = { time: this.ctx.currentTime, value }
  }

  setValueAtTime(value: number, time: number): this {
    return this.insert({ type: 'set', value, time })
  }

  linearRampToValueAtTime(value: number, time: number): this {
    return this.insert({ type: 'linear', value, time })
  }

  exponentialRampToValueAtTime(value: number, time: number): this {
    if (value === 0) throw new RangeError('An exponential ramp cannot reach zero')
    return this.insert({ type: 'exponential', value, time })
  }

  setTargetAtTime(value: number, time: number, constant: number): this {
    return this.insert({ type: 'target', value, time, constant })
  }

  setValueCurveAtTime(curve: Float32Array, time: number, duration: number): this {
    if (curve.length < 2 || !(duration > 0)) throw new RangeError('A curve needs two values and a duration')
    return this.insert({ type: 'curve', value: curve[curve.length - 1], time, curve, duration })
  }

  cancelScheduledValues(time: number): this {
    const current = this.value
    // A curve under way goes too
    this.events = this.events.filter((event) => event.time < time && (event.type !== 'curve' || endOf(event) <= time))
    if (this.events.length === 0) this.base = current
    return this
  }

  private insert(event: ParamEvent): this {
    if (!Number.isFinite(event.value) || !Number.isFinite(event.time)) throw new TypeError('The value must be finite')
    if (event.time < 0) throw new RangeError('The time cannot be negative')
    const { currentTime } = this.ctx
    // As the specification says: a ramp with nothing before it starts here
    if (this.events.length === 0 && (event.type === 'linear' || event.type === 'exponential')) {
      this.events.push({ type: 'set', value: this.value, time: currentTime })
    } else {
      void this.value
    }
    const time = Math.max(event.time, currentTime)
    const isInside = (at: number, curve: ParamEvent) => curve.type === 'curve' && at >= curve.time && at < endOf(curve) - 1e-9
    if (this.events.some((other) => isInside(time, other) || (other.time > time && isInside(other.time, { ...event, time })))) {
      throw new Error('NotSupportedError: an event overlaps a curve')
    }
    const index = this.events.findIndex((other) => other.time > time)
    this.events.splice(index < 0 ? this.events.length : index, 0, { ...event, time })
    return this
  }

  private at(time: number): number {
    let value = this.base
    let from = 0
    for (let i = 0; i < this.events.length; i++) {
      const event = this.events[i]
      if (event.time > time) {
        if (event.type !== 'linear' && event.type !== 'exponential') return value
        const progress = (time - from) / (event.time - from)
        if (event.type === 'linear') return value + (event.value - value) * progress
        return value * event.value > 0 ? value * (event.value / value) ** progress : value
      }
      if (event.type === 'target') {
        const until = Math.min(time, this.events[i + 1]?.time ?? time)
        value = event.value + (value - event.value) * Math.exp((event.time - until) / event.constant)
        from = until
      } else if (event.type === 'curve') {
        const place = Math.min(1, (time - event.time) / event.duration) * (event.curve.length - 1)
        const index = Math.min(event.curve.length - 2, Math.floor(place))
        value = event.curve[index] + (event.curve[index + 1] - event.curve[index]) * (place - index)
        from = endOf(event)
      } else {
        value = event.value
        from = event.time
      }
    }
    return value
  }
}

type Target = FakeNode | FakeParam

export class FakeNode {
  readonly context: FakeAudioContext
  readonly outputs = new Set<Target>()

  constructor(ctx: FakeAudioContext) {
    this.context = ctx
    ctx.nodes.push(this)
  }

  connect(target: Target): Target {
    if (target instanceof FakeNode && target.context !== this.context) throw new Error('InvalidAccessError: other context')
    this.outputs.add(target)
    return target
  }

  disconnect(target?: Target): void {
    if (target === undefined) this.outputs.clear()
    else if (!this.outputs.delete(target)) throw new Error('InvalidAccessError: the nodes are not connected')
  }

  /** Reads the options of the constructor into parameters and plain fields. */
  protected configure(options: object): void {
    for (const [key, value] of Object.entries(options)) {
      const field: unknown = Reflect.get(this, key)
      if (field instanceof FakeParam) field.value = value as number
      else Reflect.set(this, key, value)
    }
  }
}

export class FakeGain extends FakeNode {
  readonly gain: FakeParam

  constructor(ctx: FakeAudioContext, options: object = {}) {
    super(ctx)
    this.gain = new FakeParam(ctx, 1)
    this.configure(options)
  }
}

export class FakeFilter extends FakeNode {
  type: BiquadFilterType = 'lowpass'
  readonly frequency: FakeParam
  readonly Q: FakeParam
  readonly detune: FakeParam
  /** In dB, for the shelves and the peaks. */
  readonly gain: FakeParam

  constructor(ctx: FakeAudioContext, options: object = {}) {
    super(ctx)
    this.frequency = new FakeParam(ctx, 350)
    this.gain = new FakeParam(ctx, 0)
    this.Q = new FakeParam(ctx, 1)
    this.detune = new FakeParam(ctx, 0)
    this.configure(options)
  }
}

export class FakeDelay extends FakeNode {
  readonly delayTime: FakeParam

  constructor(ctx: FakeAudioContext, options: object = {}) {
    super(ctx)
    this.delayTime = new FakeParam(ctx, 0)
    this.configure(options)
  }
}

class FakePanner extends FakeNode {
  readonly pan: FakeParam

  constructor(ctx: FakeAudioContext, options: object = {}) {
    super(ctx)
    this.pan = new FakeParam(ctx, 0)
    this.configure(options)
  }
}

/** A point around the head. Without a listener that turns, only its place matters. */
export class FakeEars extends FakeNode {
  panningModel: PanningModelType = 'equalpower'
  readonly positionX = new FakeParam(this.context, 0)
  readonly positionY = new FakeParam(this.context, 0)
  readonly positionZ = new FakeParam(this.context, 0)

  constructor(ctx: FakeAudioContext, options: object = {}) {
    super(ctx)
    this.configure(options)
  }
}

class FakeShaper extends FakeNode {
  curve: Float32Array | null = null
  oversample: OverSampleType = 'none'

  constructor(ctx: FakeAudioContext, options: object = {}) {
    super(ctx)
    this.configure(options)
  }
}

class FakeCompressor extends FakeNode {
  readonly threshold = new FakeParam(this.context, -24)
  readonly knee = new FakeParam(this.context, 30)
  readonly ratio = new FakeParam(this.context, 12)
  readonly attack = new FakeParam(this.context, 0.003)
  readonly release = new FakeParam(this.context, 0.25)

  constructor(ctx: FakeAudioContext, options: object = {}) {
    super(ctx)
    this.configure(options)
  }
}

export class FakeAnalyser extends FakeNode {
  /** What it hears: the same value in every sample. */
  heard = 0

  getFloatTimeDomainData(samples: Float32Array): void {
    // The ears have their measures from the start
    const hasEars = this.context.nodes.some((node) => node instanceof FakeEars && node.outputs.has(this))
    samples.fill(hasEars ? 1 : this.heard)
  }
}

export class FakeSource extends FakeNode {
  onended: (() => void) | null = null
  startedAt: number | null = null
  endsAt = Infinity
  hasEnded = false

  start(when = 0): void {
    if (this.startedAt !== null) throw new Error('InvalidStateError: started twice')
    this.startedAt = Math.max(when, this.context.currentTime)
    this.context.sources.add(this)
  }

  stop(when = 0): void {
    if (this.startedAt === null) throw new Error('InvalidStateError: stopped before the start')
    if (!this.hasEnded) this.endsAt = Math.max(when, this.context.currentTime)
  }
}

export class FakeOscillator extends FakeSource {
  type: OscillatorType = 'sine'
  readonly frequency: FakeParam
  readonly detune: FakeParam

  constructor(ctx: FakeAudioContext, options: object = {}) {
    super(ctx)
    this.frequency = new FakeParam(ctx, 440)
    this.detune = new FakeParam(ctx, 0)
    this.configure(options)
  }
}

class FakeConstant extends FakeSource {
  readonly offset: FakeParam

  constructor(ctx: FakeAudioContext, options: object = {}) {
    super(ctx)
    this.offset = new FakeParam(ctx, 1)
    this.configure(options)
  }
}

export class FakeBuffer {
  readonly length: number
  readonly numberOfChannels: number
  readonly sampleRate: number
  private readonly channels: Float32Array[]

  constructor({ length, numberOfChannels = 1, sampleRate }: { length: number; numberOfChannels?: number; sampleRate: number }) {
    this.length = length
    this.numberOfChannels = numberOfChannels
    this.sampleRate = sampleRate
    this.channels = Array.from({ length: numberOfChannels }, () => new Float32Array(length))
  }

  get duration(): number {
    return this.length / this.sampleRate
  }

  getChannelData(channel: number): Float32Array {
    return this.channels[channel]
  }

  copyToChannel(samples: Float32Array, channel: number): void {
    this.channels[channel].set(samples.subarray(0, this.length))
  }
}

export class FakeBufferSource extends FakeSource {
  buffer: FakeBuffer | null = null
  loop = false
  loopStart = 0
  loopEnd = 0
  /** Seconds of the buffer where it started. */
  offset = 0
  readonly playbackRate: FakeParam

  constructor(ctx: FakeAudioContext, options: object = {}) {
    super(ctx)
    this.playbackRate = new FakeParam(ctx, 1)
    this.configure(options)
  }

  override start(when = 0, offset = 0): void {
    super.start(when)
    this.offset = offset
    if (!this.loop && this.buffer) this.endsAt = this.startedAt! + Math.max(0, this.buffer.duration - offset) / this.playbackRate.value
  }
}

/** Its module does not run: a pass starts as soon as the page says that its element plays, and never ends. */
export class FakeWorkletNode extends FakeNode {
  readonly port = {
    onmessage: null as ((event: { data: object }) => void) | null,
    postMessage: (message: { type: string; run?: number; input?: number }): void => {
      if (message.type === 'reset') this.run = message.run ?? 0
      if (message.type === 'arm') this.answer({ type: 'armed', input: message.input })
      if (message.type === 'play') this.answer({ type: 'pass', input: message.input, frame: 0, delay: 0, end: Infinity })
    }
  }
  private run = 0

  answer(event: object): void {
    const { run } = this
    queueMicrotask(() => this.port.onmessage?.({ data: { run, ...event } }))
  }
}

/** Shared by the audio of a media element and of the microphone: what they play comes from outside. */
export class FakeExternalSource extends FakeNode {}

/** What reaches it is heard by the element that plays its stream. */
export class FakeStreamDestination extends FakeNode {
  readonly track = {
    isLive: true,
    stop(): void {
      this.isLive = false
    }
  }
  readonly stream = { getTracks: () => [this.track] }
}

/** The devices of a test. An id in `broken` rejects, and `hold` makes the next changes wait. */
export class FakeSinks {
  readonly broken = new Set<string>()
  /** Every change asked to the context, in order. */
  readonly asked: string[] = []
  private gate: Promise<void> = Promise.resolve()

  async use(sinkId: string): Promise<void> {
    await this.gate
    if (this.broken.has(sinkId)) throw new DOMException('No such device', 'NotFoundError')
  }

  /** The result lets them go. */
  hold(): () => void {
    let release = () => {}
    this.gate = new Promise((resolve) => {
      release = resolve
    })
    return () => release()
  }
}

/** An element that plays a stream in one device, for the monitor. */
export class FakeSinkElement {
  static sinks = new FakeSinks()
  static created: FakeSinkElement[] = []
  srcObject: object | null = null
  sinkId = ''
  paused = true
  /** Where it was each time it began to play. */
  readonly playedIn: string[] = []

  constructor() {
    FakeSinkElement.created.push(this)
  }

  async setSinkId(sinkId: string): Promise<void> {
    await FakeSinkElement.sinks.use(sinkId)
    this.sinkId = sinkId
  }

  async play(): Promise<void> {
    this.paused = false
    this.playedIn.push(this.sinkId)
  }

  pause(): void {
    this.paused = true
  }
}

export class FakeAudioContext extends EventTarget {
  static created = 0
  readonly sampleRate = 8000
  readonly destination: FakeNode
  /** Every node ever made, oldest first. */
  readonly nodes: FakeNode[] = []
  /** Started and not ended, including the ones scheduled ahead. */
  readonly sources = new Set<FakeSource>()
  readonly audioWorklet = { addModule: () => Promise.resolve() }
  currentTime = 0
  readonly listener = Object.fromEntries(
    ['positionX', 'positionY', 'positionZ', 'forwardX', 'forwardY', 'forwardZ', 'upX', 'upY', 'upZ'].map((name) => [name, new FakeParam(this, 0)])
  )
  state: AudioContextState = 'running'
  /** As before the first gesture: a resume waits instead of failing. */
  isBlocked = false
  readonly sinks = new FakeSinks()
  sinkId = ''

  constructor() {
    super()
    FakeAudioContext.created++
    this.destination = new FakeNode(this)
  }

  resume(): Promise<void> {
    if (this.isBlocked) return new Promise(() => {})
    this.state = 'running'
    this.dispatchEvent(new Event('statechange'))
    return Promise.resolve()
  }

  async setSinkId(sinkId: string): Promise<void> {
    this.sinks.asked.push(sinkId)
    await this.sinks.use(sinkId)
    this.sinkId = sinkId
  }

  /** Moves the clock and ends the sources whose time has come. */
  advance(seconds: number): void {
    this.currentTime += seconds
    for (const source of [...this.sources]) {
      if (source.endsAt > this.currentTime) continue
      source.hasEnded = true
      this.sources.delete(source)
      source.onended?.()
    }
  }

  createGain = () => new FakeGain(this)
  createOscillator = () => new FakeOscillator(this)
  createBiquadFilter = () => new FakeFilter(this)
  createDelay = () => new FakeDelay(this)
  createWaveShaper = () => new FakeShaper(this)
  createStereoPanner = () => new FakePanner(this)
  createDynamicsCompressor = () => new FakeCompressor(this)
  createBufferSource = () => new FakeBufferSource(this)
  createMediaElementSource = () => new FakeExternalSource(this)
  createMediaStreamSource = () => new FakeExternalSource(this)
  createBuffer = (numberOfChannels: number, length: number, sampleRate: number) =>
    new FakeBuffer({ length, numberOfChannels, sampleRate })
}

/** The global names of the browser, for `vi.stubGlobal`. */
export const WEB_AUDIO_GLOBALS = {
  AnalyserNode: FakeAnalyser,
  AudioContext: FakeAudioContext,
  // Only compared with instanceof: nothing here renders offline
  OfflineAudioContext: class {},
  AudioBuffer: FakeBuffer,
  AudioBufferSourceNode: FakeBufferSource,
  AudioWorkletNode: FakeWorkletNode,
  BiquadFilterNode: FakeFilter,
  ChannelSplitterNode: FakeShaper,
  ConstantSourceNode: FakeConstant,
  ConvolverNode: FakeShaper,
  DelayNode: FakeDelay,
  DynamicsCompressorNode: FakeCompressor,
  GainNode: FakeGain,
  MediaStreamAudioDestinationNode: FakeStreamDestination,
  OscillatorNode: FakeOscillator,
  PannerNode: FakeEars,
  StereoPannerNode: FakePanner,
  WaveShaperNode: FakeShaper
}

/** Every way from one node to another, without going around a feedback loop. */
export function pathsBetween(from: FakeNode, to: FakeNode): FakeNode[][] {
  // The detector of the voice has many ways inside, and none out of it: walking them all is slow
  const sources = new Map<FakeNode, FakeNode[]>([[from, []]])
  for (const node of sources.keys()) {
    for (const next of node.outputs) {
      if (!(next instanceof FakeNode)) continue
      if (sources.has(next)) sources.get(next)!.push(node)
      else sources.set(next, [node])
    }
  }
  const arrives = new Set([to])
  for (const node of arrives) sources.get(node)?.forEach((source) => arrives.add(source))

  const walk = (node: FakeNode, path: FakeNode[]): FakeNode[][] => {
    if (node === to) return [[...path, node]]
    if (path.includes(node) || !arrives.has(node)) return []
    return [...node.outputs].flatMap((next) => (next instanceof FakeNode ? walk(next, [...path, node]) : []))
  }
  return walk(from, [])
}

/** How loud `from` arrives at `to`: the gains of each way multiplied, and the ways added up. */
export function levelBetween(from: FakeNode, to: FakeNode): number {
  return pathsBetween(from, to)
    .map((path) => path.reduce((level, node) => (node instanceof FakeGain ? level * node.gain.value : level), 1))
    .reduce((sum, level) => sum + level, 0)
}

/** The lowest low-pass, in Hz, that every sound from `from` goes through until `to`. */
export function cutoffBetween(from: FakeNode, to: FakeNode): number {
  const cutoffs = pathsBetween(from, to).map((path) =>
    Math.min(...path.map((node) => (node instanceof FakeFilter && node.type === 'lowpass' ? node.frequency.value : Infinity)))
  )
  return Math.max(...cutoffs)
}
