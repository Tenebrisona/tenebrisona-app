import { Readable } from 'node:stream'

/** What Discord takes for silence: a stereo frame of 20 ms with nothing in it. */
export const SILENCE_FRAME = Buffer.from([0xf8, 0xff, 0xfe])
/** 80 ms ahead, for a page that is busy drawing. */
const PREBUFFER = 4
/** Over 240 ms the table would hear the scare too late: the oldest ones go away. */
const MOST = 12

/**
 * The frames of Opus between the page, which makes them when it can, and Discord, which takes one every 20 ms.
 * It never ends by itself: without a frame, it gives silence.
 */
export class OpusQueue extends Readable {
  private frames: Buffer[] = []
  private isFilling = true

  constructor() {
    // Nothing is read ahead: a silence made early would come in front of a frame that arrives in time
    super({ objectMode: true, highWaterMark: 0 })
  }

  get waiting(): number {
    return this.frames.length
  }

  add(frame: Buffer): void {
    this.frames.push(frame)
    if (this.frames.length > MOST) this.frames.splice(0, this.frames.length - PREBUFFER)
  }

  override _read(): void {
    if (this.isFilling && this.frames.length >= PREBUFFER) this.isFilling = false
    const next = this.isFilling ? undefined : this.frames.shift()
    if (!next) this.isFilling = true
    this.push(next ?? SILENCE_FRAME)
  }

  override _destroy(error: Error | null, done: (error?: Error | null) => void): void {
    this.frames = []
    done(error)
  }
}
