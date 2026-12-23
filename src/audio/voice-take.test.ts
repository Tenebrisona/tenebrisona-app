import { beforeEach, afterEach, expect, it, vi } from 'vitest'
import { FakeBuffer } from './testing/fake-audio-context'
import { TAKE_SECONDS, trimTake } from './voice-take'

const RATE = 8000

function recorded(seconds: number, level: number): AudioBuffer {
  const buffer = new FakeBuffer({ length: seconds * RATE, sampleRate: RATE })
  buffer.getChannelData(0).fill(level)
  return buffer as unknown as AudioBuffer
}

beforeEach(() => vi.stubGlobal('AudioBuffer', FakeBuffer))
afterEach(() => vi.unstubAllGlobals())

it('keeps at most five seconds, and starts and ends at zero, so that the repetition does not click', () => {
  const take = trimTake(recorded(TAKE_SECONDS + 1, 0.5))!
  expect(take.duration).toBe(TAKE_SECONDS)
  const samples = take.getChannelData(0)
  expect(samples[0]).toBe(0)
  expect(samples.at(-1)).toBe(0)
  expect(samples[RATE]).toBe(0.5)
})

it('says when there is nothing to hear', () => {
  expect(trimTake(recorded(2, 0))).toBeNull()
  expect(trimTake(recorded(2, 0.00005))).toBeNull()
  expect(trimTake(recorded(0.1, 0.5))).toBeNull()
})
