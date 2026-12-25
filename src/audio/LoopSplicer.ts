import { declickLength, declickWeight, followStep, jumpAt, STEP_WINDOW } from './joint'

/** What the page tells the splicer about one of its two inputs. All times are frames of the AudioContext. */
export type SplicerCommand =
  | { type: 'reset'; run: number }
  /** Records this input from now on. Its element must wait for the answer, or its first samples could be lost. */
  | { type: 'arm'; input: number }
  /** It plays. `frame` is about when its first sample arrived, before the preroll, right to within `tolerance`. */
  | ({ type: 'play'; input: number; frame: number } & PassOptions)
  /** A better `frame` than the one of `play`, from many readings of the clocks. */
  | { type: 'arrival'; input: number; frame: number }
  /** The element stopped for lack of data and is back: the pass would have begun at `frame`. */
  | { type: 'moved'; input: number; frame: number }
  /** The real length became known. */
  | { type: 'length'; input: number; length: number }
  /** The file ended, and not where it declared. */
  | { type: 'ended'; input: number }

export interface PassOptions {
  /** From the first sample of this pass to its end. Infinity while it is unknown. */
  length: number
  tolerance: number
  /** What comes before the pass and is not heard: after a seek, a decoder needs some frames to be right. */
  preroll: number
  /** Starts where the loop repeats from, and not in its introduction or in the middle of it. */
  fromStart: boolean
  /** Ends where the file ends, and not at a cut. */
  toFileEnd: boolean
  /** The file may end up to this much before `length`. */
  padding: number
  /** Nothing comes after this pass. */
  once: boolean
  /** Of the file, as it arrives. The tail of the decoder is stretched with it. Left out, it is 1. */
  speed?: number
  /** The first pass waits in the recording until this frame, at most RECORDED_SECONDS after it arrived. */
  notBefore?: number
}

export type SplicerEvent = { run: number } & (
  | { type: 'armed'; input: number }
  /** This input is heard from `frame` on, `delay` frames after it arrived. */
  | { type: 'pass'; input: number; frame: number; delay: number; end: number }
  /** The loop fits in the recording and repeats from there: the elements are not needed anymore. */
  | { type: 'held'; frame: number; length: number }
  /** The pass ended and the other input has nothing to play. */
  | { type: 'gap' }
  /** The file goes on after the end it declared, and so does this input. */
  | { type: 'longer'; input: number }
  /** What the pass really lasts, for a file that was wrong about it. */
  | { type: 'length'; input: number; length: number }
  | { type: 'end' }
)

/** How long before the end of a pass the next one may start to be recorded, with some room. */
export const RECORDED_SECONDS = 2.5
/** The first pass is heard this late, to see the end of the file before it is played. */
const LOOKAHEAD = 512
/** Decoders add up to this much after the end of a file. */
const MAX_DECODER_TAIL = 3000
const OVERRUN_CHECK = 512
const AUDIBLE = 1e-4
const SILENCE = 1e-3
/** In declicks: 0.5 s. */
const MAX_LATENESS = 100
const MIN_PADDING = 32
/** A sound that takes longer than this to rise over SILENCE was ringing before it started. */
const MAX_RISE = 8
/** The clock of the audio thread may be wrong by this many frames. Further than that, the splicer was not running. */
const MAX_CLOCK_ERROR = 4096

class Recording {
  readonly channels: [Float32Array, Float32Array]
  private readonly mask: number
  isOn = false
  /** Of the first sample that is not zero. */
  onset = -1
  /** Of the first one over SILENCE. */
  clearOnset = -1
  /** Of the last one. */
  lastSound = -1
  /** Of the first sample of the pass; -1 until it is known. */
  anchor = -1
  estimate = -1
  written = 0
  hasMoved = false
  isTailChecked = false
  options: PassOptions | null = null

  constructor(size: number) {
    this.channels = [new Float32Array(size), new Float32Array(size)]
    this.mask = size - 1
  }

  arm(): void {
    this.isOn = true
    this.onset = this.clearOnset = this.lastSound = this.anchor = this.estimate = -1
    this.hasMoved = this.isTailChecked = false
    this.options = null
  }

  write(input: readonly Float32Array[], frame: number, count: number): void {
    const [left, right] = this.channels
    const inLeft = input[0]
    const inRight = input[1] ?? inLeft
    for (let i = 0; i < count; i++) {
      const at = (frame + i) & this.mask
      left[at] = inLeft ? inLeft[i] : 0
      right[at] = inRight ? inRight[i] : 0
      if (left[at] === 0 && right[at] === 0) continue
      this.lastSound = frame + i
      if (this.onset < 0) this.onset = frame + i
      if (this.clearOnset < 0 && (Math.abs(left[at]) > SILENCE || Math.abs(right[at]) > SILENCE)) this.clearOnset = frame + i
    }
    this.written = frame + count
  }

  read(channel: number, frame: number): number {
    return this.channels[channel][frame & this.mask]
  }

  isAudible(from: number, count: number): boolean {
    for (let i = from; i < from + count; i++) {
      if (Math.abs(this.read(0, i)) > AUDIBLE || Math.abs(this.read(1, i)) > AUDIBLE) return true
    }
    return false
  }
}

/**
 * Joins the passes of a loop on the exact sample. A media element cannot start on time, so the
 * next pass starts early on the other input, waits in a recording, and is heard when the current
 * one has played its length. The start of a pass is never faded: a drum keeps its attack.
 * It runs on the audio thread and must not allocate there, except for its rare events.
 */
export class LoopSplicer {
  private readonly tracks: [Recording, Recording]
  private readonly size: number
  private readonly declickLength: number
  private readonly emit: (event: SplicerEvent) => void
  private run = 0
  /** Input that is heard, or -1. */
  private current = -1
  /** Input that is heard next. */
  private next = 0
  private delay = 0
  private end = Infinity
  private isHeld = false
  /** Silence before the first sound of the loop, longer than the tolerance. Null until it is known. */
  private lead: number | null = null
  /** Of that silence, once the arrival it was measured from is certain. The other passes repeat it. */
  private isLeadCertain = false
  /** Input that ended its pass, until it is certain that its file ended too. */
  private leaving = -1
  private leavingDelay = 0
  private readonly last = [0, 0]
  private readonly step = [0, 0]
  /** What is added to the output, less and less, to turn a jump into a slope. */
  private readonly offset = [0, 0]
  private declickAt = 0
  /** The frame after the last one that was processed; -1 when only the clock tells. */
  private following = -1

  constructor(sampleRate: number, emit: (event: SplicerEvent) => void) {
    this.size = 2 ** Math.ceil(Math.log2(RECORDED_SECONDS * sampleRate))
    this.tracks = [new Recording(this.size), new Recording(this.size)]
    this.declickLength = declickLength(sampleRate)
    this.declickAt = this.declickLength
    this.emit = emit
  }

  handle(command: SplicerCommand): void {
    if (command.type === 'reset') return this.reset(command.run)
    const track = this.tracks[command.input]
    switch (command.type) {
      case 'arm':
        track.arm()
        this.emit({ run: this.run, type: 'armed', input: command.input })
        break
      case 'play': {
        const { length, tolerance, preroll, fromStart, toFileEnd, padding, once, speed, notBefore, frame } = command
        track.options = { length, tolerance, preroll, fromStart, toFileEnd, padding, once, speed, notBefore }
        track.estimate = frame
        break
      }
      case 'arrival':
        this.correctLead(command.input, command.frame)
        break
      case 'moved':
        track.hasMoved = true
        track.anchor = command.frame
        if (this.current === command.input && track.options) this.end = command.frame + track.options.length + this.delay
        break
      case 'length':
        this.setLength(command.input, command.length)
        break
      case 'ended': {
        if (track.anchor < 0) return
        // The news come late, but a long silence is part of the sound
        const isSilent = track.written - track.lastSound > this.declickLength * MAX_LATENESS
        const length = (isSilent ? track.written : track.lastSound + 1) - track.anchor
        this.setLength(command.input, length)
        this.emit({ run: this.run, type: 'length', input: command.input, length })
      }
    }
  }

  private setLength(input: number, length: number): void {
    const track = this.tracks[input]
    if (!track.options) return
    track.options.length = length
    if (this.current === input && !this.isHeld) this.end = track.anchor + length + this.delay
  }

  /**
   * `clock` is the `currentFrame` of the worklet. While the page changes the audio graph, Chromium may give the
   * one of the block before: believed, it would record a block over another and leave a hole after it.
   */
  process(inputs: readonly (readonly Float32Array[])[], output: readonly Float32Array[], clock: number): void {
    const count = output[0].length
    const isFollowed = this.following >= 0 && Math.abs(clock - this.following) <= MAX_CLOCK_ERROR
    const frame = isFollowed ? this.following : clock
    this.following = frame + count
    for (let i = 0; i < 2; i++) {
      const track = this.tracks[i]
      if (!track.isOn) continue
      track.write(inputs[i] ?? [], frame, count)
      this.locate(i)
    }
    this.checkLeaving()
    for (let i = 0; i < count; i++) this.writeFrame(output, i, frame + i)
  }

  private reset(run: number): void {
    this.run = run
    this.following = -1
    for (const track of this.tracks) {
      track.arm()
      track.isOn = false
    }
    this.current = this.leaving = -1
    this.next = 0
    this.end = Infinity
    this.isHeld = false
    this.lead = null
    this.isLeadCertain = false
    this.last.fill(0)
    this.step.fill(0)
    this.declickAt = this.declickLength
  }

  private onsetOf({ onset, clearOnset, options }: Recording): number {
    // Changing the speed makes a sound that follows zeros ring a little before it starts
    const isRinging = (options!.speed ?? 1) !== 1 && clearOnset - onset > MAX_RISE
    return isRinging ? clearOnset : onset
  }

  /** The first reading of the arrival may be 10 ms wrong, and the difference was taken for silence of the file. */
  private correctLead(input: number, frame: number): void {
    const track = this.tracks[input]
    const { options } = track
    if (!options?.fromStart || track.hasMoved || this.isLeadCertain) return
    this.isLeadCertain = true
    const onset = this.onsetOf(track)
    let change = frame - track.estimate
    track.estimate = frame
    if (onset >= 0) {
      const lead = onset - frame > options.tolerance ? onset - frame : 0
      change = (this.lead ?? lead) - lead
      this.lead = lead
    }
    // A pass that is not heard yet is placed again by `locate`. This one goes on, and only its end moves
    if (this.current !== input) return
    track.anchor += change
    this.end += change
  }

  /** Finds the first sample of the pass, which only the sound itself tells exactly. */
  private locate(input: number): void {
    const track = this.tracks[input]
    const { options, estimate } = track
    if (!options || track.hasMoved) return
    const onset = this.onsetOf(track)
    const isHeard = this.current === input
    if (onset >= 0) {
      if (options.fromStart && this.lead === null) {
        const lead = onset - estimate
        this.lead = lead > options.tolerance ? lead : 0
      }
      const lead = options.fromStart ? this.lead! : onset - estimate > options.tolerance ? onset - estimate : 0
      if (!isHeard && this.leaving !== input) track.anchor = onset - lead + options.preroll
    } else if (track.anchor < 0 && track.written - estimate > options.tolerance) {
      track.anchor = estimate + options.preroll
    }
  }

  private writeFrame(output: readonly Float32Array[], i: number, frame: number): void {
    if (this.current < 0) {
      const track = this.tracks[this.next]
      if (track.isOn && track.anchor >= 0 && frame >= this.firstFrame(track)) this.begin(this.next, frame)
    } else {
      if (this.end - frame <= this.lookahead(this.tracks[this.current])) this.dropPadding(frame)
      if (frame >= this.end) this.finish(frame)
    }

    const track = this.current < 0 ? null : this.tracks[this.current]
    const isDeclicking = this.declickAt < this.declickLength
    const weight = declickWeight(this.declickAt, this.declickLength)
    for (let channel = 0; channel < 2; channel++) {
      const sample = (track ? track.read(channel, frame - this.delay) : 0) + this.offset[channel] * weight
      this.step[channel] = followStep(this.step[channel], sample - this.last[channel])
      this.last[channel] = sample
      if (output[channel]) output[channel][i] = sample
    }
    if (isDeclicking) this.declickAt++
  }

  private firstFrame(track: Recording): number {
    return Math.max(track.anchor + this.lookahead(track), track.options?.notBefore ?? 0)
  }

  private lookahead({ options }: Recording): number {
    return Math.max(LOOKAHEAD, options!.padding + STEP_WINDOW)
  }

  private begin(input: number, frame: number): void {
    const track = this.tracks[input]
    this.current = input
    this.next = 1 - input
    // What was overwritten is lost: the pass starts a little later than its first sample
    this.delay = Math.min(frame - track.anchor, this.size - 256)
    this.end = track.anchor + track.options!.length + this.delay
    this.declick(track, frame - this.delay)
    this.emit({ run: this.run, type: 'pass', input, frame, delay: this.delay, end: this.end })
  }

  private finish(frame: number): void {
    const input = this.current
    const track = this.tracks[input]
    const { length, fromStart, toFileEnd, once } = track.options!
    if (once) {
      this.current = -1
      track.isOn = false
      this.declick(null, 0)
      this.emit({ run: this.run, type: 'end' })
      return
    }
    if (this.isHeld || (fromStart && !track.hasMoved && length + LOOKAHEAD + 256 <= this.size)) {
      const isFirst = !this.isHeld
      const played = this.end - this.delay - track.anchor
      this.isHeld = true
      track.isOn = false
      this.delay += played
      this.end += played
      this.declick(track, track.anchor)
      if (isFirst) this.emit({ run: this.run, type: 'held', frame, length: played })
      return
    }
    if (toFileEnd && this.goesOn(track)) return this.extend(input)

    this.leaving = toFileEnd ? input : -1
    this.leavingDelay = this.delay
    const following = this.tracks[1 - input]
    if (following.isOn && following.anchor >= 0 && following.anchor <= frame) {
      this.begin(1 - input, frame)
    } else {
      this.current = -1
      this.next = 1 - input
      this.declick(null, 0)
      this.emit({ run: this.run, type: 'gap' })
    }
  }

  /** True when the file has sound where only the tail of a decoder could still be. */
  private goesOn(track: Recording): boolean {
    const from = this.tailEnd(track)
    return track.written >= from + OVERRUN_CHECK && track.isAudible(from, OVERRUN_CHECK)
  }

  private tailEnd({ anchor, options }: Recording): number {
    return anchor + options!.length + Math.round(MAX_DECODER_TAIL / (options!.speed ?? 1))
  }

  private checkLeaving(): void {
    if (this.leaving < 0) return
    const track = this.tracks[this.leaving]
    if (track.written < this.tailEnd(track) + OVERRUN_CHECK) return
    const input = this.leaving
    this.leaving = -1
    if (!this.goesOn(track)) return
    // Back to where the file is now
    this.current = input
    this.next = 1 - input
    this.delay = this.leavingDelay
    this.declick(track, track.written - 128 - this.delay)
    this.extend(input)
  }

  private extend(input: number): void {
    this.tracks[input].options!.length = Infinity
    this.end = Infinity
    this.tracks[1 - input].isOn = false
    this.emit({ run: this.run, type: 'longer', input })
  }

  private dropPadding(frame: number): void {
    const track = this.tracks[this.current]
    if (track.isTailChecked) return
    track.isTailChecked = true
    const { padding, toFileEnd, fromStart, speed = 1 } = track.options!
    if (padding === 0 || !toFileEnd) return
    const last = this.end - this.delay - 1
    // After a seek the end is not certain, and an MP3 dies away before it. At another speed, the end rings
    const floor = fromStart && speed === 1 ? 0 : SILENCE
    let zeros = 0
    while (zeros <= padding && Math.abs(track.read(0, last - zeros)) <= floor && Math.abs(track.read(1, last - zeros)) <= floor) zeros++
    // Longer than that, it is a silence of the sound itself
    if (zeros >= MIN_PADDING / speed && zeros <= padding) this.end = Math.max(this.end - zeros, frame)
  }

  /** Hides the jump to `first`, or to silence. */
  private declick(track: Recording | null, first: number): void {
    let needed = false
    for (let channel = 0; channel < 2; channel++) {
      const last = this.last[channel]
      this.offset[channel] = track ? jumpAt(last, this.step[channel], (i) => track.read(channel, first + i)) : last
      needed ||= this.offset[channel] !== 0
    }
    this.declickAt = needed ? 0 : this.declickLength
  }
}
