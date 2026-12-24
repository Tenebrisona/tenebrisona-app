import { expect, it, vi } from 'vitest'
import { levelsOf } from './clip-levels'
import { FakeBuffer } from './testing/fake-audio-context'

const RATE = 8000
function clip(seconds: number, sampleAt: (time: number, channel: number) => number, numberOfChannels = 1): AudioBuffer {
  const buffer = new FakeBuffer({ length: seconds * RATE, numberOfChannels, sampleRate: RATE })
  for (let channel = 0; channel < numberOfChannels; channel++) {
    buffer.getChannelData(channel).forEach((_, i, samples) => (samples[i] = sampleAt(i / RATE, channel)))
  }
  return buffer as unknown as AudioBuffer
}
const tone = (time: number) => Math.sin(2 * Math.PI * 100 * time)

it('takes the loudest 0.4 s, and not the average of the file', () => {
  const { peak, rms } = levelsOf(clip(60, (time) => tone(time) * (time >= 30 && time < 30.4 ? 0.8 : 0.01)))
  expect(peak).toBeCloseTo(0.8)
  expect(rms).toBeCloseTo(0.8 / Math.SQRT2)
})

it('tells a click from a sound as loud as it that lasts', () => {
  const click = levelsOf(clip(2, (time) => (time < 0.004 ? 1 : 0)))
  expect(click.peak).toBe(1)
  expect(click.rms).toBeCloseTo(0.1)
})

it('gives the same for mono and stereo, and for a clip shorter than the window', () => {
  const { rms } = levelsOf(clip(2, tone))
  expect(levelsOf(clip(2, tone, 2)).rms).toBeCloseTo(rms)
  expect(levelsOf(clip(0.1, tone)).rms).toBeCloseTo(rms)
  expect(levelsOf(clip(1, () => 0))).toEqual({ peak: 0, rms: 0 })
})

it('reads each clip once', () => {
  const buffer = clip(1, tone)
  const read = vi.spyOn(buffer, 'getChannelData')
  levelsOf(buffer)
  levelsOf(buffer)
  expect(read).toHaveBeenCalledTimes(1)
})
