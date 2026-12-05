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

/** Straight lines that make a quarter of a sine wave. With 20, it is never 0.01 dB away from the real one. */
const STEPS = 20

/**
 * Follows a curve in short straight ramps. `setValueCurveAtTime` would do it in one call, but in Chromium any
 * change in the middle of a curve throws. This one can be replaced at any moment by the other ramps of this file.
 */
function follow(param: AudioParam, from: number, startTime: number, duration: number, levelAt: (progress: number) => number): void {
  const now = AudioEngine.currentTime
  const start = Math.max(startTime, now)
  param.cancelScheduledValues(now)
  param.setValueAtTime(param.value, now)
  if (start > now) param.linearRampToValueAtTime(from, start)
  for (let step = 1; step <= STEPS; step++) param.linearRampToValueAtTime(levelAt(step / STEPS), start + (duration * step) / STEPS)
}

/** Rises from silence so that, with `rampEqualPowerOut` at the same time, the sum of two sounds keeps its loudness. */
export function rampEqualPowerIn(param: AudioParam, targetGain: number, startTime: number, duration: number): void {
  follow(param, 0, startTime, duration, (progress) => targetGain * Math.sin((Math.PI / 2) * progress))
}

/** Falls to silence from `fromGain`, which is the value now, unless it still changes until `startTime`. */
export function rampEqualPowerOut(param: AudioParam, fromGain: number, startTime: number, duration: number): void {
  follow(param, fromGain, startTime, duration, (progress) => (progress === 1 ? 0 : fromGain * Math.cos((Math.PI / 2) * progress)))
}

/** `glideTo` at a time to come. Until then it goes to `from`. */
export function sweepTo(param: AudioParam, from: number, to: number, startTime: number, duration: number): void {
  const now = AudioEngine.currentTime
  param.cancelScheduledValues(now)
  param.setValueAtTime(param.value, now)
  param.setValueAtTime(from, Math.max(startTime, now))
  param.exponentialRampToValueAtTime(to, Math.max(startTime, now) + duration)
}
