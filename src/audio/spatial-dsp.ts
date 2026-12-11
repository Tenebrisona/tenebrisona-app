import { AudioEngine } from './AudioEngine'
import { rampTo } from './ramp'
import { cycleSeconds, sampleTrajectory, SPATIAL_DISTANCE, TRAJECTORY_POINTS } from '../shared/spatial'
import type { MovingPath, SpatialMotion, SpatialPath, TrajectoryOptions, TrajectoryPoint } from '../shared/spatial'

/** From where the sound is to a new way, without a jump. */
const GLIDE = 0.05
/** Of one cycle of a loop. */
const TABLE_LENGTH = 1024
/** The Q of a low-pass without a peak at the cut, in the dB that Web Audio asks for. */
const FLAT_Q = -3

export interface Moving extends SpatialMotion {
  /** Left out, it comes from the right. */
  way?: Pick<TrajectoryOptions, 'side' | 'seed'>
}

/** Two ears around the head of who listens. The numbers of a place go into its parameters, in this order. */
interface Ears {
  node: AudioNode
  params: AudioParam[]
  /** With the gain that comes after it. */
  read: (point: TrajectoryPoint) => number[]
}

/** One channel, because a point in the air has no sides. */
const ONE_POINT = { channelCount: 1, channelCountMode: 'explicit' } as const

/** `distance` only for who does not count on the panner for the level of what is far. */
export function createEars(ctx: BaseAudioContext, distance: Partial<PannerOptions> = SPATIAL_DISTANCE): Ears {
  try {
    const node = new PannerNode(ctx, { ...ONE_POINT, panningModel: 'HRTF', ...distance })
    return { node, params: [node.positionX, node.positionY, node.positionZ], read: ({ x, y, z, gainCompensation }) => [x, y, z, gainCompensation] }
  } catch {
    // Without a panner of three dimensions, the side is still heard
    const node = new StereoPannerNode(ctx)
    return {
      node, params: [node.pan],
      read: ({ x, y, z, gainCompensation }) => {
        const meters = Math.max(1, Math.hypot(x, y, z))
        return [x / Math.max(1e-3, Math.hypot(x, z)), gainCompensation / (1 + SPATIAL_DISTANCE.rolloffFactor * (meters - 1))]
      }
    }
  }
}

/** The measures take about 0.2 s to be read. Before the first gesture the context is stopped, and nothing would ever be heard. */
const LONGEST_WAIT_MS = 1000
const LOOK_AGAIN_MS = 10

let loading: Promise<void> | null = null

/**
 * The browser reads its measures of the ears once, with the first panner that needs them, and that panner is silent
 * until then. Await it before a sound that cannot lose its attack. Without any sound that moves, nobody calls it.
 *
 * It listens to a silent corner of the only context. A context of its own, without a clock, would tell the exact moment,
 * but Chromium freezes when a page is closed or loaded again in the middle of that.
 */
export function earsReady(): Promise<void> {
  loading ??= (async () => {
    const { ctx } = AudioEngine
    const source = new ConstantSourceNode(ctx)
    const ears = createEars(ctx).node
    const meter = new AnalyserNode(ctx, { fftSize: 32 })
    source.connect(ears).connect(meter)
    source.start()
    const samples = new Float32Array(32)
    const deadline = performance.now() + LONGEST_WAIT_MS
    for (;;) {
      meter.getFloatTimeDomainData(samples)
      if (samples.some((sample) => sample !== 0) || performance.now() > deadline) break
      await new Promise((resolve) => setTimeout(resolve, LOOK_AGAIN_MS))
    }
    source.stop()
    for (const node of [source, ears, meter]) node.disconnect()
  })().catch(() => {})
  return loading
}

export interface SpatialStage {
  readonly path: MovingPath
  input: AudioNode
  output: AudioNode
  /** The times of the AudioContext between which a shot goes all the way. With no end yet, it waits at the beginning. */
  follow: (start: number, end: number) => void
  /** False when what changed needs another stage in the place of this one. */
  set: (motion: Moving) => boolean
  /** Of a loop: how much of its cycle has passed, from 0 to 1. */
  phase: () => number
  close: () => void
}

export interface StageOptions {
  /** A loop goes around for as long as it lasts, moved by a source of its own. */
  isLoop: boolean
  /** Where a loop is in its cycle, from 0 to 1. */
  phase?: number
}

const isMoving = (path: SpatialPath): path is MovingPath => path !== 'off'

/** Air, ears and the level that they take: a sound that moves around the head. Null for one that does not. */
export function createSpatialStage(ctx: BaseAudioContext, motion: Moving, { isLoop, phase = 0 }: StageOptions): SpatialStage | null {
  const { spatial_path: path } = motion
  if (!isMoving(path)) return null
  const air = new BiquadFilterNode(ctx, { type: 'lowpass', Q: FLAT_Q })
  const ears = createEars(ctx)
  const level = new GainNode(ctx)
  air.connect(ears.node).connect(level)
  const params = [...ears.params, level.gain, air.frequency]
  const highest = ctx.sampleRate / 2

  let current = motion
  const at = (progress: number): number[] => {
    const { spatial_depth: depth, spatial_speed: speed, way = { side: 1 } } = current
    const point = sampleTrajectory(path, progress, { depth, speed, ...way, isLoop })
    return [...ears.read(point), Math.min(highest, point.airCutoffHz)]
  }
  const stage = { path, input: air, output: level }
  const disconnect = (...nodes: AudioNode[]) => [air, ears.node, level, ...nodes].forEach((node) => node.disconnect())

  if (isLoop) {
    const cycle = createCycle(ctx, params, at)
    cycle.start(cycleSeconds(path, motion.spatial_speed), phase)
    return {
      ...stage,
      follow: () => {},
      set(next) {
        const isSameWay = next.spatial_path === path && next.spatial_depth === current.spatial_depth && next.way?.side === current.way?.side
        if (!isSameWay) return false
        if (next.spatial_speed !== current.spatial_speed) cycle.setSeconds(cycleSeconds(path, next.spatial_speed))
        current = next
        return true
      },
      phase: cycle.phase,
      close: () => disconnect(...cycle.stop())
    }
  }

  let time: { start: number; end: number } | null = null
  at(0).forEach((value, i) => { params[i].value = value })
  /** Only on the clock of the sound: no timer has a say in where it is. */
  const schedule = (isHeard: boolean) => {
    if (!time) return
    const { start, end } = time
    const now = ctx.currentTime
    const seconds = end === Infinity ? Infinity : Math.max(1e-3, end - start)
    const placeAt = (moment: number) => at(Math.min(1, Math.max(0, (moment - start) / seconds)))
    const from = isHeard ? now + GLIDE : now
    const moments = [from]
    if (seconds !== Infinity) {
      for (let i = 0; i < TRAJECTORY_POINTS; i++) {
        const moment = start + (i / (TRAJECTORY_POINTS - 1)) * seconds
        if (moment > from) moments.push(moment)
      }
    }
    const places = moments.map(placeAt)
    params.forEach((param, i) => {
      const value = isHeard ? param.value : places[0][i]
      param.cancelScheduledValues(now)
      param.setValueAtTime(value, now)
      moments.forEach((moment, j) => {
        if (moment > now) param.linearRampToValueAtTime(places[j][i], moment)
      })
    })
  }
  return {
    ...stage,
    follow(start, end) {
      if (time?.start === start && time.end === end) return
      // The first time, or before it is heard, it may be anywhere
      const isHeard = time !== null && ctx.currentTime > time.start + GLIDE
      // Its end is only not known any more: it goes on the way that it had
      if (isHeard && end === Infinity && time?.end !== Infinity) return
      time = { start, end }
      schedule(isHeard)
    },
    set(next) {
      if (next.spatial_path !== path) return false
      const isSame = next.spatial_depth === current.spatial_depth && next.spatial_speed === current.spatial_speed && next.way?.side === current.way?.side
      current = next
      if (!isSame) schedule(true)
      return true
    },
    phase: () => 0,
    close: () => disconnect()
  }
}

/** One cycle of a way, read over and over by the sound engine itself: a slow oscillator with the shape of the way. */
function createCycle(ctx: BaseAudioContext, params: readonly AudioParam[], at: (progress: number) => number[]) {
  const table = ctx.createBuffer(params.length, TABLE_LENGTH, ctx.sampleRate)
  const channels = params.map(() => new Float32Array(TABLE_LENGTH))
  for (let i = 0; i < TABLE_LENGTH; i++) at(i / TABLE_LENGTH).forEach((value, channel) => { channels[channel][i] = value })
  channels.forEach((samples, channel) => table.copyToChannel(samples, channel))

  const splitter = new ChannelSplitterNode(ctx, { numberOfOutputs: params.length })
  params.forEach((param, channel) => {
    // What the table says is added to it
    param.value = 0
    splitter.connect(param, channel)
  })
  const source = new AudioBufferSourceNode(ctx, { buffer: table, loop: true })
  source.connect(splitter)
  const rateOf = (seconds: number) => table.duration / seconds

  let [passed, since, length] = [0, 0, 1]
  const phase = () => (passed + (ctx.currentTime - since) / length) % 1
  return {
    phase,
    start(seconds: number, from: number): void {
      ;[passed, since, length] = [from, ctx.currentTime, seconds]
      source.playbackRate.value = rateOf(seconds)
      source.start(0, from * table.duration)
    },
    /** From where it is, faster or slower. */
    setSeconds(seconds: number): void {
      ;[passed, since, length] = [phase(), ctx.currentTime, seconds]
      rampTo(source.playbackRate, rateOf(seconds), GLIDE)
    },
    stop(): AudioNode[] {
      source.stop()
      return [source, splitter]
    }
  }
}
