import { AudioEngine } from './AudioEngine'
import { MAX_DECODED_SECONDS } from './clip'
import type { LoopRange } from './loop-range'

/** Decoded, all the stems of a scene take up to about 350 MB. Longer ones are read as they play. */
const MAX_GROUP_SECONDS = 900
/** For what is ready to wait for the slowest file. One that comes later still comes in step. */
const PATIENCE_MS = 4000
/** From the last stem that is ready to the first sample: for all of them to be scheduled ahead. */
const LEAD = { decoded: 0.3, read: 0.8 }
/** Files of the same music may differ by the padding of their format. More than this is another length. */
const PADDING_SECONDS = 0.1

/** When the first sample of the group is heard, and how long each stem has to be to stay in step. */
export interface GroupStart {
  at: number
  length: number
}

/** Waits until everyone arrives or gives up, or until the first one waited enough. */
class Gathering {
  private readonly missing: Set<StemSeat>
  private readonly onComplete: () => void
  private timer: ReturnType<typeof setTimeout> | undefined
  private open!: () => void
  readonly done = new Promise<void>((resolve) => (this.open = resolve))
  isOver = false

  constructor(seats: Iterable<StemSeat>, onComplete: () => void) {
    this.missing = new Set(seats)
    this.onComplete = onComplete
  }

  expect(seat: StemSeat): void {
    if (!this.isOver) this.missing.add(seat)
  }

  arrive(seat: StemSeat): Promise<void> {
    this.missing.delete(seat)
    if (this.missing.size === 0) this.finish()
    else if (!this.isOver) this.timer ??= setTimeout(() => this.finish(), PATIENCE_MS)
    return this.done
  }

  /** Someone gave up. When nobody waits, there is nothing to start. */
  leave(seat: StemSeat, isEmpty: boolean): void {
    if (this.isOver) return
    this.missing.delete(seat)
    if (isEmpty) clearTimeout(this.timer)
    else if (this.missing.size === 0) this.finish()
  }

  private finish(): void {
    if (this.isOver) return
    this.isOver = true
    clearTimeout(this.timer)
    this.onComplete()
    this.open()
  }
}

/**
 * The time that the stems of one music share. Each one is where it would be if all had started on the same
 * sample, so one that loads late, was edited or comes in later is in step without asking the others.
 */
export class StemClock {
  private readonly seats = new Set<StemSeat>()
  private readonly measured = new Gathering([], () => (this.isDecoded = this.fitsInMemory()))
  private readonly ready = new Gathering([], () => this.begin())
  private isDecoded = false
  private start: GroupStart | null = null
  private chooseStart: ((earliest: number) => number) | undefined

  /**
   * Call before anything is awaited: the group waits for who is already here. `chooseStart` is asked once, when
   * they are ready, for the time of the first sample, which may be the next bar of the music before. `earliest`
   * is how many seconds they need.
   */
  join(signal: AbortSignal, chooseStart?: (earliest: number) => number): StemSeat {
    this.chooseStart ??= chooseStart
    const seat: StemSeat = {
      length: 0,
      measure: async (length) => {
        seat.length = length
        await this.measured.arrive(seat)
        // One that came later may be too much for what is already decoded
        return this.isDecoded && this.fitsInMemory()
      },
      begin: async (length) => {
        seat.length = length
        await this.ready.arrive(seat)
        return this.start!
      }
    }
    this.seats.add(seat)
    this.measured.expect(seat)
    this.ready.expect(seat)
    signal.addEventListener('abort', () => {
      this.seats.delete(seat)
      const isEmpty = this.seats.size === 0
      this.measured.leave(seat, isEmpty)
      this.ready.leave(seat, isEmpty)
    }, { once: true })
    return seat
  }

  private fitsInMemory(): boolean {
    const lengths = [...this.seats].map(({ length }) => length)
    return Math.max(...lengths) <= MAX_DECODED_SECONDS && lengths.reduce((sum, length) => sum + length, 0) <= MAX_GROUP_SECONDS
  }

  private begin(): void {
    const lengths = [...this.seats].map(({ length }) => length).filter((length) => length > 0)
    const earliest = this.isDecoded ? LEAD.decoded : LEAD.read
    this.start = {
      at: this.chooseStart?.(earliest) ?? AudioEngine.currentTime + earliest,
      length: Math.min(...lengths)
    }
  }
}

/** The place of one stem in its group. */
export interface StemSeat {
  /** Seconds of the file inside the cut, as far as it is known. */
  length: number
  /** With what the file declares. True when it is to be decoded. */
  measure: (length: number) => Promise<boolean>
  /** With what was really read, when it is ready to be heard. */
  begin: (length: number) => Promise<GroupStart>
}

/** The same range, as long as the group when only the padding makes it longer. */
export function inStep(range: LoopRange, { length }: GroupStart): LoopRange {
  const extra = range.end - range.start - length
  return extra > 0 && extra <= PADDING_SECONDS ? { ...range, end: range.start + length } : range
}

/** Where in the file a loop is, this many seconds of the file after it began. */
export function phaseOf(elapsed: number, { start, end, repeat }: LoopRange): number {
  const position = start + elapsed
  return position < end ? position : repeat + ((position - end) % (end - repeat))
}
