import { AudioEngine } from './AudioEngine'
import { ROOM_SECONDS, stoneRoom, swingOf, TURNTABLE, TURNTABLE_DELAY_SECONDS, valveCurve } from './acoustic-dsp'
import { glideTo, rampTo } from './ramp'
import { recordNoise, rectifierCurve } from './voice-dsp'
import type { AssetFilterType, AssetSound } from '../shared/asset-sound'
import type { Asset } from '../shared/types/investigation.types'

/** From one way of sounding to another, and for a level to follow a slider. */
const CROSSFADE = 0.05
/** The slopes of a filter without a peak at the cut, in the dB that Web Audio asks for. */
const FLAT_Q = -3
/** Two in a row leave about an octave, as an old radio does. */
const RADIO_Q = 0.9
/** With all of the room, the sound itself is this much lower, as if it were far. */
const ROOM_DISTANCE = 0.6
/** How fast the noise of the record follows the sound. */
const RECORD_FOLLOW_HZ = 8
/** Under everything that is heard. A valve moves the center of the wave. */
const RUMBLE_HZ = 30
/** Gives back part of what the radio takes from a sound with every frequency. */
const RADIO_GAIN = 2

/** What the jitter of one shot drew, from -1 to 1. */
export interface Draw {
  pitch: number
  volume: number
  pan: number
}

export const NO_DRAW: Draw = { pitch: 0, volume: 0, pan: 0 }

/** `random` goes from 0 to 1. */
export function drawShot(random: () => number): Draw {
  return { pitch: random() * 2 - 1, volume: random() * 2 - 1, pan: random() * 2 - 1 }
}

/** How much faster than the file it plays. */
export function speedOf({ pitch_semitones, pitch_jitter_cents }: AssetSound, draw = NO_DRAW): number {
  return 2 ** ((pitch_semitones + (draw.pitch * pitch_jitter_cents) / 100) / 12)
}

/** Never over the top of the volume slider. */
export function volumeOf({ volume, volume_jitter_db }: Pick<Asset, 'volume' | 'volume_jitter_db'>, draw: Draw): number {
  return Math.min(1, volume * 10 ** ((draw.volume * volume_jitter_db) / 20))
}

/** The sound with the side of one shot. */
export function placed<T extends Pick<AssetSound, 'pan' | 'pan_jitter'>>(sound: T, draw: Draw): T {
  return { ...sound, pan: Math.max(-1, Math.min(1, sound.pan + draw.pan * sound.pan_jitter)) }
}

/** A fade of the sound in seconds, or `fallback` when it has none of its own. */
export const fadeOr = (ms: number, fallback: number) => (ms > 0 ? ms / 1000 : fallback)

/** The fade out of a sound with an echo after it, in seconds. The echo never ends at once. */
export const fadeOutOf = ({ fade_out_ms }: Pick<AssetSound, 'fade_out_ms'>, echo: number): number =>
  Math.max(fade_out_ms / 1000, Math.min(1, echo / 2))

type Shape = Pick<AssetSound, 'filter_type' | 'filter_hz' | 'pan' | 'room_mix' | 'vintage'>

export interface Fades {
  /** Times of the AudioContext. The end is Infinity for a loop, or while it is not known. */
  start: number
  end: number
  /** Seconds. */
  fadeIn: number
  fadeOut: number
}

/** Part of a branch, with one control from 0 to 1. */
interface Stage {
  input: AudioNode
  output: AudioNode
  set: (amount: number, change: (param: AudioParam, value: number) => void) => void
  close: () => void
}

/** One way from the sound to what follows it. */
interface Branch {
  type: AssetFilterType
  filters: BiquadFilterNode[]
  machine: Stage | null
  room: Stage | null
  panner: StereoPannerNode | null
  gain: GainNode
  input: AudioNode
}

const isPlain = ({ filter_type, pan, room_mix, vintage }: Shape) => filter_type === 'off' && pan === 0 && room_mix === 0 && vintage === 0

/** Seconds that the room is still heard after the sound. */
export const roomTail = ({ room_mix }: Pick<AssetSound, 'room_mix'>) => (room_mix > 0 ? ROOM_SECONDS : 0)

/**
 * A panner adds one side to the other: up to 3 dB more power when they are alike, and none when they
 * are not. Taking half of it leaves any file within 1.5 dB of its level in the center.
 */
const panLevel = (pan: number) => (1 + Math.sin((Math.abs(pan) * Math.PI) / 2)) ** -0.25
const levelOf = ({ filter_type, pan }: Shape) => (filter_type === 'bandpass' ? RADIO_GAIN : 1) * panLevel(pan)

/** How much higher than in the file a peak can come out: a panner puts both channels on one side. */
export function highestLift(sound: Shape & Pick<AssetSound, 'pan_jitter'>): number {
  const pan = Math.min(1, Math.abs(sound.pan) + sound.pan_jitter)
  // The room adds to the sound more than it takes from it
  return levelOf({ ...sound, pan }) * (1 + Math.sin((pan * Math.PI) / 2)) * (1 + (1 - ROOM_DISTANCE) * sound.room_mix)
}

/**
 * What one playback goes through between two nodes: the old machine, filter, room, pan, and the fades that belong
 * to the sound itself. While these are the default ones, it is only a cable, and each part only exists when it is used.
 */
export class AssetChain {
  private readonly from: AudioNode
  private readonly to: AudioNode
  /** With the ones that are fading out. Empty while it is a cable. */
  private readonly branches = new Set<Branch>()
  private current: Branch | null = null
  private envelope: GainNode | null = null
  private isClosed = false

  constructor(from: AudioNode, to: AudioNode, sound: Shape) {
    this.from = from
    this.to = to
    if (isPlain(sound)) from.connect(to)
    else this.current = this.open(sound, levelOf(sound))
  }

  /** Changes a sound that is heard, without a click. */
  update(sound: Shape): void {
    if (this.isClosed || (!this.current && isPlain(sound))) return
    const { current } = this
    if (current && current.type === sound.filter_type && (current.panner || sound.pan === 0) &&
      (current.room || sound.room_mix === 0) && (current.machine || sound.vintage === 0)) {
      for (const { frequency } of current.filters) glideTo(frequency, sound.filter_hz, CROSSFADE)
      if (current.panner) rampTo(current.panner.pan, sound.pan, CROSSFADE)
      const ramp = (param: AudioParam, value: number) => rampTo(param, value, CROSSFADE)
      current.machine?.set(sound.vintage, ramp)
      current.room?.set(sound.room_mix, ramp)
      ramp(current.gain.gain, levelOf(sound))
      return
    }
    const old = current ?? this.replaceCable()
    this.current = this.open(sound, 0)
    rampTo(this.current.gain.gain, levelOf(sound), CROSSFADE)
    rampTo(old.gain.gain, 0, CROSSFADE)
    setTimeout(() => this.close(old), CROSSFADE * 1000 + 50)
  }

  /** Call again when the end moves. Fades longer than the sound meet in the middle. */
  setFades({ start, end, fadeIn, fadeOut }: Fades): void {
    const hasFadeOut = fadeOut > 0 && end !== Infinity
    if (this.isClosed || (!this.envelope && fadeIn === 0 && !hasFadeOut)) return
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
    for (const { room, gain } of this.branches) if (room) rampTo(gain.gain, 0, seconds)
  }

  disconnect(): void {
    if (this.isClosed) return
    this.isClosed = true
    this.from.disconnect()
    for (const branch of this.branches) disconnectBranch(branch)
    this.envelope?.disconnect()
  }

  private open({ filter_type, filter_hz, pan, room_mix, vintage }: Shape, level: number): Branch {
    const { ctx } = AudioEngine
    const type = filter_type
    const filters = type === 'off' ? [] : Array.from({ length: type === 'bandpass' ? 2 : 1 }, () =>
      new BiquadFilterNode(ctx, { type, frequency: filter_hz, Q: type === 'bandpass' ? RADIO_Q : FLAT_Q }))
    // With one channel, a panner would take 3 dB from the center
    const panner = pan === 0 ? null : new StereoPannerNode(ctx, { pan, channelCount: 2, channelCountMode: 'explicit' })
    const gain = new GainNode(ctx, { gain: level })
    const machine = vintage > 0 ? createMachine(ctx) : null
    const room = room_mix > 0 ? createRoom(ctx) : null
    const now = (param: AudioParam, value: number) => { param.value = value }
    machine?.set(vintage, now)
    room?.set(room_mix, now)
    const single = (node: AudioNode) => ({ input: node, output: node })
    const parts = [...(machine ? [machine] : []), ...filters.map(single), ...(room ? [room] : []), ...(panner ? [single(panner)] : []), single(gain)]
    parts.reduce((last, part) => {
      last.output.connect(part.input)
      return part
    })
    gain.connect(this.envelope ?? this.to)
    const [{ input }] = parts
    this.from.connect(input)
    const branch: Branch = { type, filters, machine, room, panner, gain, input }
    this.branches.add(branch)
    return branch
  }

  /** The same sound through a gain, which can fade out. */
  private replaceCable(): Branch {
    const branch = this.open({ filter_type: 'off', filter_hz: 0, pan: 0, room_mix: 0, vintage: 0 }, 1)
    this.from.disconnect(this.envelope ?? this.to)
    return branch
  }

  private insertEnvelope(): GainNode {
    const envelope = AudioEngine.ctx.createGain()
    envelope.connect(this.to)
    const ends = this.branches.size > 0 ? [...this.branches].map(({ gain }) => gain) : [this.from]
    for (const node of ends) {
      node.connect(envelope)
      node.disconnect(this.to)
    }
    return envelope
  }

  private close(branch: Branch): void {
    if (this.isClosed) return
    this.from.disconnect(branch.input)
    disconnectBranch(branch)
    this.branches.delete(branch)
  }
}

function disconnectBranch({ filters, machine, room, panner, gain }: Branch): void {
  machine?.close()
  room?.close()
  for (const node of [...filters, ...(panner ? [panner] : []), gain]) node.disconnect()
}

/** Made once for each rate, and only when a sound uses it. */
function keep(make: (sampleRate: number) => Float32Array<ArrayBuffer>[]): (ctx: BaseAudioContext) => AudioBuffer {
  const buffers = new Map<number, AudioBuffer>()
  return ({ sampleRate }) => {
    let buffer = buffers.get(sampleRate)
    if (!buffer) {
      const channels = make(sampleRate)
      buffer = new AudioBuffer({ length: channels[0].length, numberOfChannels: channels.length, sampleRate })
      channels.forEach((samples, channel) => buffer!.copyToChannel(samples, channel))
      buffers.set(sampleRate, buffer)
    }
    return buffer
  }
}
const roomBuffer = keep(stoneRoom)
const recordBuffer = keep((sampleRate) => [recordNoise(sampleRate)])

/** The sound, lower, and the answer of the stone. */
function createRoom(ctx: BaseAudioContext): Stage {
  const input = new GainNode(ctx)
  const output = new GainNode(ctx)
  const direct = new GainNode(ctx)
  const wet = new GainNode(ctx)
  const stone = new ConvolverNode(ctx, { buffer: roomBuffer(ctx) })
  input.connect(direct).connect(output)
  input.connect(wet).connect(stone).connect(output)
  return {
    input,
    output,
    set: (amount, change) => {
      change(direct.gain, 1 - ROOM_DISTANCE * amount)
      change(wet.gain, amount)
    },
    close: () => [input, direct, wet, stone, output].forEach((node) => node.disconnect())
  }
}

/** The turntable, the valve, and the surface of the record, which is silent when the sound is. */
function createMachine(ctx: BaseAudioContext): Stage {
  const input = new DelayNode(ctx, { maxDelayTime: 4 * TURNTABLE_DELAY_SECONDS, delayTime: TURNTABLE_DELAY_SECONDS })
  const wobble = TURNTABLE.map(({ hz }) => ({ source: new OscillatorNode(ctx, { frequency: hz }), swing: new GainNode(ctx) }))
  for (const { source, swing } of wobble) source.connect(swing).connect(input.delayTime)

  const clean = new GainNode(ctx)
  const hot = new GainNode(ctx)
  const valve = new WaveShaperNode(ctx, { curve: valveCurve() })
  const output = new BiquadFilterNode(ctx, { type: 'highpass', frequency: RUMBLE_HZ, Q: FLAT_Q })
  input.connect(clean).connect(output)
  input.connect(valve).connect(hot).connect(output)

  const record = new AudioBufferSourceNode(ctx, { buffer: recordBuffer(ctx), loop: true })
  const rectifier = new WaveShaperNode(ctx, { curve: rectifierCurve() })
  const smoother = new BiquadFilterNode(ctx, { type: 'lowpass', frequency: RECORD_FOLLOW_HZ, Q: -6 })
  const follower = new GainNode(ctx, { gain: 0 })
  const noise = new GainNode(ctx)
  input.connect(rectifier).connect(smoother).connect(follower.gain)
  record.connect(follower).connect(noise).connect(output)

  const sources = [record, ...wobble.map(({ source }) => source)]
  for (const source of sources) source.start()
  return {
    input,
    output,
    set: (amount, change) => {
      change(clean.gain, 1 - amount)
      change(hot.gain, amount)
      change(noise.gain, amount)
      wobble.forEach(({ swing }, i) => change(swing.gain, amount * swingOf(TURNTABLE[i])))
    },
    close: () => {
      for (const source of sources) source.stop()
      for (const node of [input, clean, hot, valve, output, rectifier, smoother, follower, noise, ...sources, ...wobble.map(({ swing }) => swing)]) node.disconnect()
    }
  }
}
