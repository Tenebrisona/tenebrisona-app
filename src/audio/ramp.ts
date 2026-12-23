import { AudioEngine } from './AudioEngine'

/** Ramps from the current value, replacing whatever was scheduled. */
export function rampTo(param: AudioParam, value: number, seconds: number): void {
  const now = AudioEngine.currentTime
  param.cancelScheduledValues(now)
  param.setValueAtTime(param.value, now)
  param.linearRampToValueAtTime(value, now + seconds)
}

/** The same for a frequency, which is heard in ratios. Both ends must be above zero. */
export function glideTo(param: AudioParam, value: number, seconds: number): void {
  const now = AudioEngine.currentTime
  param.cancelScheduledValues(now)
  param.setValueAtTime(param.value, now)
  param.exponentialRampToValueAtTime(value, now + seconds)
}
