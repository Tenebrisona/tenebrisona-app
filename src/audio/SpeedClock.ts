import { AudioEngine } from './AudioEngine'
import { rampTo } from './ramp'

/** A new speed is reached in this time. */
const GLIDE = 0.05

/** Where a sound is, in its own seconds, while its speed changes. */
export class SpeedClock {
  /** Time of the AudioContext and position from which the last speed counts. */
  private at: number
  private position: number
  private from: number
  private speed: number

  constructor(position: number, speed: number, at: number) {
    this.at = at
    this.position = position
    this.from = this.speed = speed
  }

  positionAt(time: number): number {
    const elapsed = Math.max(0, time - this.at)
    const gliding = Math.min(elapsed, GLIDE)
    const extra = (this.from - this.speed) * (gliding - gliding ** 2 / (2 * GLIDE))
    return this.position + elapsed * this.speed + extra
  }

  /** When it gets to `position`, if the speed stays. */
  timeOf(position: number): number {
    const extra = ((this.from - this.speed) * GLIDE) / 2
    return this.at + Math.max(0, position - this.position - extra) / this.speed
  }

  change(rate: AudioParam, speed: number): void {
    const now = AudioEngine.currentTime
    const progress = Math.min(1, Math.max(0, now - this.at) / GLIDE)
    this.position = this.positionAt(now)
    this.from += (this.speed - this.from) * progress
    this.speed = speed
    this.at = Math.max(this.at, now)
    rampTo(rate, speed, GLIDE)
  }
}
