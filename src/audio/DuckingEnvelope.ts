const DUCK_LEVEL = 0.15
const ATTACK_TIME = 0.05 // seconds to duck down
const RELEASE_TIME = 0.8 // seconds to come back after the effect ends

/**
 * Automates one gain parameter: down, hold while any effect is playing, up.
 * A short effect fired over a longer one does not shorten the hold.
 */
export class DuckingEnvelope {
  private readonly gain: AudioParam
  private holdUntil = 0

  constructor(gain: AudioParam) {
    this.gain = gain
  }

  duck(now: number, duration: number): void {
    this.holdOnlyUntil(now, Math.max(this.holdUntil, now + duration))
  }

  /** Replaces the end of the hold, also with an earlier one. */
  holdOnlyUntil(now: number, end: number): void {
    this.holdUntil = Math.max(end, now + ATTACK_TIME)
    this.restartFromCurrentValue(now)
    this.gain.linearRampToValueAtTime(DUCK_LEVEL, now + ATTACK_TIME)
    // Without this point, the way up would start right after the attack.
    this.gain.setValueAtTime(DUCK_LEVEL, this.holdUntil)
    this.gain.linearRampToValueAtTime(1, this.holdUntil + RELEASE_TIME)
  }

  /** Brings the volume back now, when the effects are stopped early. */
  release(now: number): void {
    this.holdUntil = now
    this.restartFromCurrentValue(now)
    this.gain.linearRampToValueAtTime(1, now + RELEASE_TIME)
  }

  private restartFromCurrentValue(now: number): void {
    const current = this.gain.value
    this.gain.cancelScheduledValues(now)
    this.gain.setValueAtTime(current, now)
  }
}
