import { describe, expect, it } from 'vitest'
import { clipBuffer, computePeaks, cutLoop, cutOneShot } from './clip'

const ones = (length: number) => new Float32Array(length).fill(1)
const ramp = (length: number) => Float32Array.from({ length }, (_, i) => i)

describe('cutOneShot', () => {
  it('copies the samples between the cut points, without touching the source', () => {
    const source = ramp(100)
    expect([...cutOneShot(source, 10, 15, 0)]).toEqual([10, 11, 12, 13, 14])
    cutOneShot(source, 10, 50, 5)
    expect(source).toEqual(ramp(100))
  })

  it('fades both edges when both were cut', () => {
    const clip = cutOneShot(ones(100), 10, 90, 10)
    expect(clip).toHaveLength(80)
    expect(clip[0]).toBe(0)
    expect(clip[5]).toBeCloseTo(0.5)
    expect(clip[10]).toBe(1)
    expect(clip[69]).toBe(1)
    expect(clip[79]).toBe(0)
  })

  it('leaves the original start and end alone', () => {
    const head = cutOneShot(ones(100), 0, 50, 10)
    expect(head[0]).toBe(1)
    expect(head[49]).toBe(0)
    const tail = cutOneShot(ones(100), 50, 100, 10)
    expect(tail[0]).toBe(0)
    expect(tail[49]).toBe(1)
  })

  it('never overlaps the fades of a very short clip', () => {
    expect([...cutOneShot(ones(100), 10, 14, 10)]).toEqual([0, 0.5, 0.5, 0])
  })
})

describe('cutLoop', () => {
  it('keeps the length and ends on the sample before the start', () => {
    const clip = cutLoop(ramp(100), 40, 80, 10)
    expect(clip).toHaveLength(40)
    expect(clip[0]).toBe(40)
    expect(clip[29]).toBe(69)
    expect(clip[39]).toBe(39)
  })

  it('does not touch a file that goes around without a jump', () => {
    const wave = Float32Array.from({ length: 100 }, (_, i) => Math.sin((2 * Math.PI * i) / 50))
    expect(cutLoop(wave, 0, 100, 10)).toEqual(wave)
  })

  it('turns a jump into a slope when nothing precedes the start, and keeps the start', () => {
    const clip = cutLoop(ramp(100), 0, 50, 10)
    expect(clip[0]).toBe(0)
    expect(clip[39]).toBe(39)
    expect(clip[44]).toBeCloseTo(44 - 49 * 0.25)
    expect(clip[49]).toBe(0)
  })

  it('keeps the power of a tail that has nothing to do with what precedes the start', () => {
    // Each of the two sounds is one where the other is zero
    const samples = new Float32Array(200)
    for (let i = 0; i < 200; i++) samples[i] = i < 100 ? i % 2 : (i + 1) % 2
    const clip = cutLoop(samples, 100, 200, 100)
    expect(Math.hypot(clip[48], clip[49])).toBeCloseTo(1, 1)
  })

  it('does not blend two sounds that would cancel each other', () => {
    const wave = Float32Array.from({ length: 150 }, (_, i) => Math.sin((2 * Math.PI * i) / 100))
    const clip = cutLoop(wave, 50, 100, 50)
    expect(Math.min(...clip.subarray(10, 40).map(Math.abs))).toBeGreaterThan(0.5)
  })

  it('leads into the end of the introduction, and leaves the way from it to the loop as it is', () => {
    const clip = cutLoop(ramp(200), 40, 160, 10, 80)
    expect(clip).toHaveLength(120)
    expect([...clip.subarray(0, 110)]).toEqual([...ramp(200).subarray(40, 150)])
    // After the last sample comes the one at 80
    expect(clip[119]).toBe(79)
  })

  it('turns the jump to the end of the introduction into a slope when they cannot be blended', () => {
    const wave = Float32Array.from({ length: 200 }, (_, i) => (i < 100 ? 1 : -1) * (0.5 + 0.1 * Math.sin(i)))
    const clip = cutLoop(wave, 0, 200, 20, 50)
    expect(clip[199]).toBeCloseTo(clip[50], 5)
    expect([...clip.subarray(0, 180)]).toEqual([...wave.subarray(0, 180)])
  })

  it('bounds the blend by the clip length', () => {
    const clip = cutLoop(ramp(100), 50, 54, 10)
    expect(clip).toHaveLength(4)
    expect(clip[3]).toBe(49)
  })
})

describe('clipBuffer', () => {
  const fakeBuffer = (channels: number, length: number, sampleRate: number) => {
    const data = Array.from({ length: channels }, () => ones(length))
    return {
      numberOfChannels: channels,
      length,
      sampleRate,
      getChannelData: (channel: number) => data[channel],
      copyToChannel: (samples: Float32Array, channel: number) => data[channel].set(samples)
    } as unknown as AudioBuffer
  }
  const ctx = { createBuffer: fakeBuffer } as unknown as BaseAudioContext

  it('cuts every channel at the times given in seconds', () => {
    const clip = clipBuffer(ctx, fakeBuffer(2, 3000, 1000), { start: 1, end: 2.5 }, 'oneshot')
    expect(clip.length).toBe(1500)
    expect(clip.getChannelData(1)[0]).toBe(0)
    expect(clip.getChannelData(1)[700]).toBe(1)
  })

  it('stays inside the buffer', () => {
    expect(clipBuffer(ctx, fakeBuffer(1, 3000, 1000), { start: 2, end: 9 }, 'loop').length).toBe(1000)
    expect(clipBuffer(ctx, fakeBuffer(1, 3000, 1000), { start: 5, end: 9 }, 'loop').length).toBe(1)
  })
})

describe('computePeaks', () => {
  it('takes the loudest channel of each slice, relative to the loudest slice', () => {
    const left = Float32Array.from([0.1, -0.25, 0, 0])
    const right = Float32Array.from([0, 0, 0.5, 0.1])
    expect([...computePeaks([left, right], 2)]).toEqual([0.5, 1])
  })

  it('handles silence and files shorter than the slice count', () => {
    expect([...computePeaks([new Float32Array(8)], 2)]).toEqual([0, 0])
    expect([...computePeaks([ones(2)], 4)]).toEqual([1, 1, 1, 1])
  })
})
