import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { loadAudio, unloadAudio } from './testing/load-audio'
import type { LoadedAudio } from './testing/load-audio'

let audio: LoadedAudio
let ramp: typeof import('./ramp')
beforeEach(async () => {
  audio = await loadAudio()
  ramp = await import('./ramp')
})
afterEach(unloadAudio)

const gain = (value: number) => {
  const { gain } = audio.AudioEngine.ctx.createGain()
  gain.value = value
  return gain
}
/** Moves the clock in small steps and calls `check` at each one. */
const during = (seconds: number, check: () => void) => {
  for (let time = 0; time < seconds; time += 0.013) {
    audio.ctx.advance(0.013)
    check()
  }
}

describe('equal power', () => {
  it('keeps the loudness of two sounds within 0.05 dB, all the way', () => {
    const [out, into] = [gain(1), gain(0)]
    ramp.rampEqualPowerOut(out, 1, 0.5, 4)
    ramp.rampEqualPowerIn(into, 1, 0.5, 4)
    during(5, () => expect(Math.abs(10 * Math.log10(out.value ** 2 + into.value ** 2))).toBeLessThan(0.05))
    expect([out.value, into.value]).toEqual([0, 1])
  })

  it('is never 0.01 dB from the real curve', () => {
    const into = gain(0)
    ramp.rampEqualPowerIn(into, 0.8, 0, 2)
    during(1.95, () => {
      const exact = 0.8 * Math.sin((Math.PI / 4) * audio.ctx.currentTime)
      expect(Math.abs(20 * Math.log10(into.value / exact))).toBeLessThan(0.01)
    })
  })

  it('does not change before it starts', () => {
    const [out, into] = [gain(0.6), gain(0)]
    ramp.rampEqualPowerOut(out, 0.6, 1, 2)
    ramp.rampEqualPowerIn(into, 1, 1, 2)
    during(0.95, () => expect([out.value, into.value]).toEqual([0.6, 0]))
  })

  it.each([
    ['a cut', (param: AudioParam) => ramp.rampTo(param, 0, 0.03), 0],
    ['another rise', (param: AudioParam) => ramp.rampEqualPowerIn(param, 1, 0, 1), 1],
    ['another fall', (param: AudioParam) => ramp.rampEqualPowerOut(param, param.value, 0, 1), 0],
    ['a fall that waits', (param: AudioParam) => ramp.rampEqualPowerOut(param, param.value, 3, 1), 0]
  ])('gives way to %s in the middle, without an error or a jump', (_name, interrupt, end) => {
    for (const start of [ramp.rampEqualPowerIn, ramp.rampEqualPowerOut]) {
      const param = gain(start === ramp.rampEqualPowerIn ? 0 : 1)
      start(param, 1, audio.ctx.currentTime, 2)
      audio.ctx.advance(1)
      const before = param.value
      expect(before).toBeCloseTo(Math.SQRT1_2)
      expect(() => interrupt(param)).not.toThrow()
      expect(param.value).toBe(before)
      audio.ctx.advance(0.001)
      // The fastest of them falls in 30 ms
      expect(Math.abs(param.value - before)).toBeLessThan(0.03)
      audio.ctx.advance(5)
      expect(param.value).toBe(end)
    }
  })
})

it('sweeps a frequency only from its time on', () => {
  const { frequency } = audio.AudioEngine.ctx.createBiquadFilter()
  frequency.value = 4000
  ramp.sweepTo(frequency, 3000, 300, 1, 2)
  audio.ctx.advance(0.9)
  expect(frequency.value).toBe(4000)
  audio.ctx.advance(1.1)
  expect(frequency.value).toBeCloseTo(Math.sqrt(3000 * 300))
  audio.ctx.advance(1)
  expect(frequency.value).toBe(300)
})
