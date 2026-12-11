import { AudioEngine } from './AudioEngine'
import { createMachine, createRoom, ROOM_DISTANCE, ROOM_SECONDS } from './acoustic-dsp'
import { glideTo, rampTo } from './ramp'
import { createSpatialStage } from './spatial-dsp'
import type { Moving, SpatialStage } from './spatial-dsp'
import type { Stage } from '../shared/acoustics'
import { filterStages, levelOf } from '../shared/asset-shape'
import type { AssetFilterType, AssetSound } from '../shared/asset-sound'
import { NO_MOTION, SPATIAL_LIFT } from '../shared/spatial'

export { drawShot, fadeOutOf, moved, NO_DRAW, placed, speedOf, volumeOf } from '../shared/asset-shape'
export type { Draw } from '../shared/asset-shape'

/** From one way of sounding to another, and for a level to follow a slider. */
const CROSSFADE = 0.05

/** A fade of the sound in seconds, or `fallback` when it has none of its own. */
export const fadeOr = (ms: number, fallback: number) => (ms > 0 ? ms / 1000 : fallback)

type Shape = Pick<AssetSound, 'filter_type' | 'filter_hz' | 'pan' | 'room_mix' | 'vintage'> & Moving

export interface Fades {
  /** Times of the AudioContext. The end is Infinity for a loop, or while it is not known. */
  start: number
  end: number
  /** Seconds. */
  fadeIn: number
  fadeOut: number
}

/** One way from the sound to what follows it. */
interface Branch {
  type: AssetFilterType
  filters: BiquadFilterNode[]
  machine: Stage | null
  room: Stage | null
  panner: StereoPannerNode | null
  spatial: SpatialStage | null
  gain: GainNode
  input: AudioNode
}

const isPlain = ({ filter_type, pan, room_mix, vintage, spatial_path }: Shape) =>
  filter_type === 'off' && pan === 0 && room_mix === 0 && vintage === 0 && spatial_path === 'off'
/** One that moves around has its side in the way that it goes. */
const sideOf = ({ pan, spatial_path }: Shape) => (spatial_path === 'off' ? pan : 0)

/** Seconds that the room is still heard after the sound. */
export const roomTail = ({ room_mix }: Pick<AssetSound, 'room_mix'>) => (room_mix > 0 ? ROOM_SECONDS : 0)

/** How much higher than in the file a peak can come out: a panner puts both channels on one side, and an ear lifts the highs. */
export function highestLift(sound: Shape & Pick<AssetSound, 'pan_jitter'>): number {
  const pan = Math.min(1, Math.abs(sound.pan) + sound.pan_jitter)
  // The room adds to the sound more than it takes from it
  const side = sound.spatial_path === 'off' ? 1 + Math.sin((pan * Math.PI) / 2) : SPATIAL_LIFT
  return levelOf({ ...sound, pan }) * side * (1 + (1 - ROOM_DISTANCE) * sound.room_mix)
}

/**
 * What one playback goes through between two nodes: the fades that belong to the sound itself, the old machine,
 * filter, room, and pan or a way around the head. A fade comes first, so that the room still answers after it. While these are the default ones, it is only a cable, and each part only exists when it is used.
 */
export class AssetChain {
  private readonly from: AudioNode
  private readonly to: AudioNode
  /** With the ones that are fading out. Empty while it is a cable. */
  private readonly branches = new Set<Branch>()
  private current: Branch | null = null
  private envelope: GainNode | null = null
  private isClosed = false
  private readonly isLoop: boolean
  /** Of the sound, for a way that starts in the middle of it. */
  private time: Pick<Fades, 'start' | 'end'> | null = null

  /** A loop goes around for as long as it lasts. Any other sound goes its way once, from its start to its end. */
  constructor(from: AudioNode, to: AudioNode, sound: Shape, { isLoop = false } = {}) {
    this.from = from
    this.to = to
    this.isLoop = isLoop
    if (isPlain(sound)) from.connect(to)
    else this.current = this.open(sound, levelOf(sound))
  }

  /** Changes a sound that is heard, without a click. */
  update(sound: Shape): void {
    if (this.isClosed || (!this.current && isPlain(sound))) return
    const { current } = this
    if (current && current.type === sound.filter_type && (current.panner || sideOf(sound) === 0) &&
      (current.room || sound.room_mix === 0) && (current.machine || sound.vintage === 0) &&
      (current.spatial ? current.spatial.set(sound) : sound.spatial_path === 'off')) {
      for (const { frequency } of current.filters) glideTo(frequency, sound.filter_hz, CROSSFADE)
      if (current.panner) rampTo(current.panner.pan, sideOf(sound), CROSSFADE)
      const ramp = (param: AudioParam, value: number) => rampTo(param, value, CROSSFADE)
      current.machine?.set(sound.vintage, ramp)
      current.room?.set(sound.room_mix, ramp)
      ramp(current.gain.gain, levelOf(sound))
      return
    }
    const old = current ?? this.replaceCable()
    this.current = this.open(sound, 0, current?.spatial?.phase())
    rampTo(this.current.gain.gain, levelOf(sound), CROSSFADE)
    rampTo(old.gain.gain, 0, CROSSFADE)
    setTimeout(() => this.close(old), CROSSFADE * 1000 + 50)
  }

  /** Call again when the end moves. Fades longer than the sound meet in the middle. */
  setFades({ start, end, fadeIn, fadeOut }: Fades): void {
    if (this.isClosed) return
    this.time = { start, end }
    for (const { spatial } of this.branches) spatial?.follow(start, end)
    const hasFadeOut = fadeOut > 0 && end !== Infinity
    if (!this.envelope && fadeIn === 0 && !hasFadeOut) return
    const now = AudioEngine.currentTime
    const scale = Math.min(1, Math.max(0, end - start) / (fadeIn + fadeOut || 1))
    const rise = fadeIn * scale
    const fall = hasFadeOut ? fadeOut * scale : 0
    const levelAt = (time: number) =>
      Math.max(0, Math.min(1, rise > 0 ? (time - start) / rise : 1, fall > 0 ? (end - time) / fall : 1))

    this.envelope ??= this.insertEnvelope()
    const { gain } = this.envelope
    // What is already heard goes to its new level in a ramp
    const isStarting = now < start + CROSSFADE
    const from = isStarting ? now : now + CROSSFADE
    gain.cancelScheduledValues(now)
    gain.setValueAtTime(isStarting ? levelAt(now) : gain.value, now)
    if (!isStarting) gain.linearRampToValueAtTime(levelAt(from), from)
    const points = [
      ...(rise > 0 ? [start, start + rise] : []),
      ...(fall > 0 ? [end - fall, end] : [])
    ]
    for (const time of points) if (time > from) gain.linearRampToValueAtTime(levelAt(time), time)
  }

  /** Silences what is still in the room, which the end of the sound does not. */
  hush(seconds: number): void {
    if (this.isClosed) return
    for (const { room } of this.branches) if (room?.echo) rampTo(room.echo, 0, seconds)
  }

  disconnect(): void {
    if (this.isClosed) return
    this.isClosed = true
    this.from.disconnect()
    for (const branch of this.branches) disconnectBranch(branch)
    this.envelope?.disconnect()
  }

  /** What the branches come from. */
  private get source(): AudioNode {
    return this.envelope ?? this.from
  }

  private open(sound: Shape, level: number, phase = 0): Branch {
    const { ctx } = AudioEngine
    const { filter_type, filter_hz, room_mix, vintage } = sound
    const pan = sideOf(sound)
    const type = filter_type
    const filters = filterStages(type).map((Q) => new BiquadFilterNode(ctx, { type: type as BiquadFilterType, frequency: filter_hz, Q }))
    // With one channel, a panner would take 3 dB from the center
    const panner = pan === 0 ? null : new StereoPannerNode(ctx, { pan, channelCount: 2, channelCountMode: 'explicit' })
    const spatial = createSpatialStage(ctx, sound, { isLoop: this.isLoop, phase })
    if (this.time) spatial?.follow(this.time.start, this.time.end)
    const gain = new GainNode(ctx, { gain: level })
    const machine = vintage > 0 ? createMachine(ctx) : null
    const room = room_mix > 0 ? createRoom(ctx) : null
    const now = (param: AudioParam, value: number) => { param.value = value }
    machine?.set(vintage, now)
    room?.set(room_mix, now)
    const single = (node: AudioNode) => ({ input: node, output: node })
    const parts = [...(machine ? [machine] : []), ...filters.map(single), ...(room ? [room] : []), ...(panner ? [single(panner)] : []), ...(spatial ? [spatial] : []), single(gain)]
    parts.reduce((last, part) => {
      last.output.connect(part.input)
      return part
    })
    gain.connect(this.to)
    const [{ input }] = parts
    this.source.connect(input)
    const branch: Branch = { type, filters, machine, room, panner, spatial, gain, input }
    this.branches.add(branch)
    return branch
  }

  /** The same sound through a gain, which can fade out. */
  private replaceCable(): Branch {
    const branch = this.open({ filter_type: 'off', filter_hz: 0, pan: 0, room_mix: 0, vintage: 0, ...NO_MOTION }, 1)
    this.source.disconnect(this.to)
    return branch
  }

  private insertEnvelope(): GainNode {
    const envelope = AudioEngine.ctx.createGain()
    const next = this.branches.size > 0 ? [...this.branches].map(({ input }) => input) : [this.to]
    for (const node of next) {
      envelope.connect(node)
      this.from.disconnect(node)
    }
    this.from.connect(envelope)
    return envelope
  }

  private close(branch: Branch): void {
    if (this.isClosed) return
    this.source.disconnect(branch.input)
    disconnectBranch(branch)
    this.branches.delete(branch)
  }
}

function disconnectBranch({ filters, machine, room, panner, spatial, gain }: Branch): void {
  machine?.close()
  room?.close()
  spatial?.close()
  for (const node of [...filters, ...(panner ? [panner] : []), gain]) node.disconnect()
}
