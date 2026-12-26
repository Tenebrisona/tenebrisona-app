import { afterEach, describe, expect, it, vi } from 'vitest'
import { FakeBufferSource } from '../testing/fake-audio-context'
import { loadAudio, unloadAudio } from '../testing/load-audio'
import type { FileScan } from './FileScan'

afterEach(unloadAudio)

const RATE = 8000
type Handlers = Parameters<FileScan['play']>[3]

/** A file whose pieces of half a second come when they are asked for. `sampleAt` gives the sound. */
async function start({ from = 0, repeat = 0, end = 2, loop = true, speed = 1, at = undefined as number | undefined, busy = 0, sampleAt = (time: number) => time / 100 } = {}) {
  const audio = await loadAudio()
  const { playStream } = await import('./stream-playback')
  const passes: number[] = []
  const state = { isBroken: false }
  const scan = {
    play(begin: number, until: number, ahead: number, { onChunk, onEnd, onError }: Handlers) {
      passes.push(begin)
      let at = begin
      let wanted = ahead
      const send = () => {
        while (wanted > 0 && at < until) {
          if (state.isBroken) return onError()
          const seconds = Math.min(0.5, until - at)
          const plane = Float32Array.from({ length: Math.round(seconds * RATE) }, (_, i) => sampleAt(at + i / RATE))
          at += seconds
          wanted--
          onChunk({ type: 'chunk', id: 1, time: at - seconds, planes: [plane], sampleRate: RATE })
        }
        if (at >= until && wanted >= 0) {
          wanted = -Infinity
          onEnd()
        }
      }
      queueMicrotask(send)
      return { more: () => (wanted++, queueMicrotask(send)), stop: () => (wanted = -Infinity) }
    }
  } as unknown as FileScan
  const callbacks = { onStart: vi.fn(), onEndsAt: vi.fn<(time: number) => void>(), onEnded: vi.fn(), onError: vi.fn() }
  const stream = playStream(scan, { from, repeat, end, loop, speed, at }, audio.ctx.destination as unknown as AudioNode, callbacks)
  // The page does something else before the first piece arrives
  audio.ctx.advance(busy)
  const wait = async (seconds: number) => {
    for (let i = 0; i < seconds * 20; i++) {
      await Promise.resolve()
      audio.advance(0.05)
    }
  }
  const sources = () => audio.ctx.nodes.filter((node) => node instanceof FakeBufferSource)
  /** What is scheduled, in order: when it starts and its samples, without the one that it repeats from the piece before. */
  const pieces = () => sources().map((source, i) => {
    const samples = source.buffer!.getChannelData(0)
    const at = source.startedAt!
    if (i === 0) return { at, offset: source.offset, samples }
    const repeated = 1 / RATE
    const isCut = source.offset > 0
    return { at: isCut ? at : at + repeated / speed, offset: isCut ? source.offset - repeated : 0, samples: samples.subarray(1) }
  })
  return { audio, stream, passes, state, callbacks, wait, pieces, sources }
}

it('ends each piece on the sample where the next one starts, which both have', async () => {
  const { wait, sources } = await start({ end: 60, speed: 1.06 })
  await wait(3)
  const all = sources()
  for (const [i, source] of all.entries()) {
    if (i === 0) continue
    const before = all[i - 1]
    // The very same number: two that differ by a rounding could leave a hole of one sample, or play it twice
    expect(before.endsAt).toBe(source.startedAt)
    expect(source.buffer!.getChannelData(0)[0]).toBe(before.buffer!.getChannelData(0).at(-1))
  }
})

it('starts the next pass right after the last sample, and turns only the jump into a slope', async () => {
  const { wait, pieces } = await start()
  await wait(1)
  const [last, first] = pieces().slice(3, 5)
  expect(first.at).toBeCloseTo(last.at + 0.5, 9)
  // From the last level down to the start of the file in 5 ms, and then as it is
  expect(first.samples[0]).toBeCloseTo(last.samples.at(-1)!, 4)
  expect(first.samples[40]).toBeCloseTo(40 / RATE / 100, 6)
  expect(last.samples.at(-1)).toBeCloseTo(2 / 100, 4)
})

it('plays the introduction once, and joins the end to where it ends', async () => {
  const { stream, passes, wait, pieces } = await start({ repeat: 1.5, end: 3 })
  await wait(5)
  expect(passes.slice(0, 4)).toEqual([0, 1.5, 1.5, 1.5])
  const [last, again] = pieces().slice(5, 7)
  expect(again.at).toBeCloseTo(last.at + 0.5, 9)
  expect(again.samples[0]).toBeCloseTo(last.samples.at(-1)!, 4)
  expect(again.samples[100]).toBeCloseTo((1.5 + 100 / RATE) / 100, 6)
  expect(stream.position()).toBeGreaterThan(1.5)
  expect(stream.position()).toBeLessThan(3)
})

it('leaves the attack of a drum as it is', async () => {
  const { wait, pieces } = await start({ sampleAt: (time) => (time === 0 ? 0.9 : (Math.round(time * RATE) % 2 ? -0.8 : 0.8) * Math.exp(-time * 10)) })
  await wait(1)
  const [first, , , , again] = pieces()
  expect(again.samples).toEqual(first.samples)
})

it('does not read a short loop much faster than it is heard', async () => {
  const { audio, wait, passes } = await start({ end: 0.1 })
  await wait(1)
  expect(audio.ctx.sources.size).toBeLessThan(30)
  await wait(4)
  expect(passes.length).toBeGreaterThan(40)
  expect(passes.length).toBeLessThan(80)
})

it('goes on from where it stopped when the file is back in time', async () => {
  const { wait, state, callbacks, pieces } = await start({ end: 60 })
  await wait(2)
  state.isBroken = true
  await wait(5)
  state.isBroken = false
  await wait(10)
  expect(callbacks.onError).not.toHaveBeenCalled()
  const all = pieces()
  for (const [i, { at, samples }] of all.entries()) {
    if (i > 0) expect(at).toBeCloseTo(all[i - 1].at + 0.5, 9)
    expect(samples[100]).toBeCloseTo((i * 0.5 + 100 / RATE) / 100, 5)
  }
})

it('gives up once, when there is nothing left to hear', async () => {
  const { wait, state, callbacks } = await start({ end: 60 })
  await wait(2)
  state.isBroken = true
  await wait(7)
  expect(callbacks.onError).not.toHaveBeenCalled()
  await wait(10)
  expect(callbacks.onError).toHaveBeenCalledTimes(1)
})

it('ends a sound that plays once without a click', async () => {
  const { wait, callbacks, pieces } = await start({ loop: false, sampleAt: () => 0.5 })
  await wait(3)
  expect(callbacks.onEnded).toHaveBeenCalledTimes(1)
  const all = pieces()
  // It opens from silence, too
  expect(all[0].samples[0]).toBe(0)
  expect(all.at(-1)!.samples[0]).toBe(0.5)
  expect(all.at(-1)!.samples.at(-1)).toBeLessThan(0.01)
})

it('plays the pieces one after the other at another speed', async () => {
  const { audio, stream, wait, pieces } = await start({ end: 60, speed: 2 })
  await wait(3)
  const all = pieces()
  for (const [i, { at }] of all.entries()) if (i > 0) expect(at).toBeCloseTo(all[i - 1].at + 0.25, 9)
  expect(stream.position()).toBeCloseTo((audio.ctx.currentTime - all[0].at) * 2, 5)
})

it('tells when a sound that plays once ends, and again when it is late', async () => {
  const { audio, wait, state, callbacks, pieces } = await start({ end: 60, from: 40, loop: false })
  await wait(1)
  expect(callbacks.onEndsAt.mock.calls).toEqual([[pieces()[0].at + 20]])
  // The page was held for longer than what was scheduled
  audio.advance(15)
  await wait(1)
  const late = pieces().findIndex(({ at }, i) => i > 0 && at > pieces()[i - 1].at + 0.51)
  expect(late).toBeGreaterThan(0)
  expect(callbacks.onEndsAt).toHaveBeenCalledTimes(2)
  expect(callbacks.onEndsAt.mock.calls[1][0]).toBeCloseTo(pieces()[late].at + 20 - late * 0.5, 6)
  expect(state.isBroken).toBe(false)
})

describe('in step with others', () => {
  it('starts on the sample that was asked for, and stays there pass after pass', async () => {
    const { wait, pieces } = await start({ at: 0.8, from: 0.5 })
    await wait(8)
    // The first pass has the 1.5 s that are left, and the others have 2 s
    expect(pieces().slice(0, 9).map(({ at, offset }) => [at, offset])).toEqual([0.8, 1.3, 1.8, 2.3, 2.8, 3.3, 3.8, 4.3, 4.8].map((at) => [expect.closeTo(at, 9), 0]))
  })

  it('leaves out what is read too late, and does not push the rest', async () => {
    const { wait, pieces } = await start({ at: 0.2, end: 20, busy: 0.9 })
    await wait(0.1)
    const [missed, cut, next] = pieces()
    expect(missed.offset).toBe(0.5)
    expect(cut).toMatchObject({ at: expect.closeTo(0.95, 9), offset: expect.closeTo(0.25, 9) })
    expect(next).toMatchObject({ at: expect.closeTo(1.2, 9), offset: 0 })
  })
})
