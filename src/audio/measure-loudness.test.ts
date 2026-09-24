import { afterEach, describe, expect, it, vi } from 'vitest'
import { FakeLibrary } from './testing/fake-media'
import { loadAudio, unloadAudio } from './testing/load-audio'
import type { FileScan } from './peaks/FileScan'

afterEach(() => {
  unloadAudio()
  vi.doUnmock('./peaks/FileScan')
  vi.restoreAllMocks()
})

const RATE = 48_000
const db = (value: number) => 10 ** (value / 20)
const sine = (hz: number, level: number, rate = RATE) => (time: number) => level * Math.sin(2 * Math.PI * hz * Math.round(time * rate) / rate)
const make = (seconds: number, sampleAt: (time: number) => number, rate = RATE) =>
  Float32Array.from({ length: Math.round(seconds * rate) }, (_, i) => sampleAt(i / rate))

/** Uniform noise, whose power is a third of the one of its peak. */
function noise(seconds: number, level: number): Float32Array {
  let seed = 7919
  return make(seconds, () => {
    seed = (seed * 48_271) % 2_147_483_647
    return level * ((seed / 2_147_483_647) * 2 - 1)
  })
}

async function load() {
  await loadAudio()
  return import('./measure-loudness')
}
async function measure(planes: Float32Array[], rate = RATE) {
  const { LoudnessMeter } = await load()
  const meter = new LoudnessMeter(rate)
  // In pieces that end anywhere
  for (let from = 0; from < planes[0].length; from += 7777) meter.add(planes.map((plane) => plane.subarray(from, from + 7777)))
  return meter.read()
}

describe('the loudness', () => {
  it.each([44_100, 48_000, 96_000])('is the one of the standard for a sine of 997 Hz, at %d Hz', async (rate) => {
    const tone = make(3, sine(997, db(-20), rate), rate)
    const { measured_lufs, peak_db } = await measure([tone, tone], rate)
    // In one channel it would be -23.01, and two of them are 3.01 dB more
    expect(measured_lufs).toBeCloseTo(-20, 1)
    expect(peak_db).toBeCloseTo(-20, 1)
  })

  it('is the same for one channel, which both speakers play', async () => {
    const tone = make(3, sine(997, db(-20)))
    expect((await measure([tone])).measured_lufs).toBeCloseTo((await measure([tone, tone])).measured_lufs!, 6)
    // Heard on one side only, it is quieter
    expect((await measure([tone, new Float32Array(tone.length)])).measured_lufs).toBeCloseTo(-23, 1)
  })

  it('follows the level of a noise, whose highs count more', async () => {
    const [loud, low] = [await measure([noise(3, db(-10))]), await measure([noise(3, db(-30))])]
    expect(loud.measured_lufs! - low.measured_lufs!).toBeCloseTo(20, 3)
    expect(loud.peak_db).toBeCloseTo(-10, 1)
    // -10 dB of peak, -4.77 of power, +3.01 for two sides, -0.69 of the standard and about +3.3 of the highs
    expect(loud.measured_lufs).toBeGreaterThan(-10)
    expect(loud.measured_lufs).toBeLessThan(-8)
  })

  it('hardly counts the lows', async () => {
    expect((await measure([make(3, sine(25, db(-20)))])).measured_lufs).toBeLessThan(-28)
  })

  it('leaves the pauses out', async () => {
    const speech = make(20, (time) => (time < 10 ? sine(997, db(-20))(time) : sine(997, db(-45))(time)))
    expect((await measure([speech])).measured_lufs).toBeCloseTo(-20, 0)
    const silent = make(20, (time) => (time < 10 ? sine(997, db(-20))(time) : 0))
    expect((await measure([silent])).measured_lufs).toBeCloseTo(-20, 0)
  })

  it('is null for silence, and there is one for a click shorter than a block', async () => {
    expect(await measure([new Float32Array(RATE)])).toEqual({ measured_lufs: null, peak_db: null })
    const hiss = await measure([make(2, sine(997, db(-90)))])
    expect(hiss.measured_lufs).toBeNull()
    expect(hiss.peak_db).toBeCloseTo(-90, 1)
    expect((await measure([make(0.2, sine(997, db(-20)))])).measured_lufs).toBeCloseTo(-20, 0)
  })
})

describe('the volume', () => {
  it('goes down to the target, and never over the volume of the file', async () => {
    const { levelVolume } = await load()
    expect(levelVolume({ measured_lufs: -12, peak_db: -6 })).toBeCloseTo(db(-6))
    expect(levelVolume({ measured_lufs: -30, peak_db: -20 })).toBe(1)
    expect(levelVolume({ measured_lufs: -12, peak_db: -6 }, -24)).toBeCloseTo(db(-12))
  })

  it('leaves no peak over -1 dBFS', async () => {
    const { levelVolume } = await load()
    expect(levelVolume({ measured_lufs: -25, peak_db: 0 })).toBeCloseTo(db(-1))
    expect(levelVolume({ measured_lufs: -17, peak_db: 3 })).toBeCloseTo(db(-4))
  })

  it('is not known without a measure', async () => {
    const { levelVolume } = await load()
    expect(levelVolume({ measured_lufs: null, peak_db: null })).toBeNull()
    expect(levelVolume({ measured_lufs: null, peak_db: -90 })).toBeNull()
  })
})

describe('a file', () => {
  /** A tone that is louder after `louderAt`, read in pieces. */
  async function scan(duration: number, { louderAt = Infinity, isUnreadable = false } = {}) {
    const audio = await loadAudio()
    vi.useRealTimers()
    vi.spyOn(console, 'warn').mockImplementation(() => {})
    const reads: [number, number][] = []
    let open = 0
    vi.doMock('./peaks/FileScan', () => ({
      FileScan: class {
        constructor() { open++ }
        async open() {
          if (isUnreadable) throw new Error('unreadable')
          return duration
        }
        play(from: number, to: number, ahead: number, { onChunk, onEnd }: Parameters<FileScan['play']>[3]) {
          reads.push([from, to])
          let [at, wanted] = [from, ahead]
          const send = () => {
            for (; wanted > 0 && at < to; wanted--, at += 0.5) {
              const level = (time: number) => (time < louderAt ? db(-30) : db(-10))
              const plane = make(Math.min(0.5, to - at), (time) => level(at + time) * sine(500, 1, 8000)(time), 8000)
              onChunk({ type: 'chunk', id: 1, time: at, planes: [plane], sampleRate: 8000 })
            }
            if (at >= to && wanted > 0) {
              wanted = -Infinity
              onEnd()
            }
          }
          queueMicrotask(send)
          return { more: () => (wanted++, queueMicrotask(send)), stop: () => {} }
        }
        close() { open-- }
      }
    }))
    const library = new FakeLibrary(audio.ctx)
    library.files.set(1, { duration })
    const module = await import('./measure-loudness')
    return { ...module, library, reads, left: () => open }
  }

  it('is measured only inside its cut, and tells how long all of it is', async () => {
    const { measureAsset, reads, left } = await scan(20, { louderAt: 10 })
    const quiet = await measureAsset({ id: 1, start_ms: 2000, end_ms: 8000 })
    expect(reads).toEqual([[2, 8]])
    expect(quiet.duration_ms).toBe(20_000)
    expect(quiet.peak_db).toBeCloseTo(-30, 0)
    const loud = await measureAsset({ id: 1, start_ms: 12_000, end_ms: null })
    expect(loud.measured_lufs! - quiet.measured_lufs!).toBeCloseTo(20, 1)
    expect(left()).toBe(0)
  })

  it('is measured in excerpts from end to end when it is long', async () => {
    const { measureAsset, reads } = await scan(7200)
    await measureAsset({ id: 1, start_ms: 0, end_ms: null })
    expect(reads).toHaveLength(20)
    expect(reads.reduce((sum, [from, to]) => sum + to - from, 0)).toBeCloseTo(300)
    expect(reads[0][0]).toBeCloseTo(172.5)
    expect(reads.at(-1)![1]).toBeCloseTo(7200 - 172.5)
  })

  it('is decoded by the browser when only it can read it, unless it is too long', async () => {
    const short = await scan(20, { isUnreadable: true })
    // The buffers of the tests are silent
    expect(await short.measureAsset({ id: 1, start_ms: 0, end_ms: null })).toEqual({ duration_ms: 20_000, measured_lufs: null, peak_db: null })
    expect(short.library.decoded).toEqual([1])
    expect(short.left()).toBe(0)
    unloadAudio()
    const long = await scan(700, { isUnreadable: true })
    await expect(long.measureAsset({ id: 1, start_ms: 0, end_ms: null })).rejects.toThrow('too long')
    expect(long.library.decoded).toEqual([])
  })

  it('tells its duration without being decoded', async () => {
    const { readDuration, library } = await scan(61.5)
    expect(await readDuration({ id: 1 })).toBe(61_500)
    expect(library.decoded).toEqual([])
  })
})
