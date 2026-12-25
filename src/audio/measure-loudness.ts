import { AudioEngine } from './AudioEngine'
import { MAX_DECODED_SECONDS } from './AssetSource'
import { readSeconds } from './effect-limit'
import { FileScan } from './peaks/FileScan'
import type { Chunk } from './peaks/FileScan'
import { BLOCK_SECONDS, toDb } from './voice-loudness'
import type { AssetMeasures } from '../shared/asset-metadata'
import { assetUrl } from '../shared/local-audio'
import { resolveTrim } from '../shared/trim'
import type { Trim } from '../shared/trim'
import type { Asset } from '../shared/types/investigation.types'

type Measured = Trim & Pick<Asset, 'id'>

/** The blocks of BS.1770 start each quarter of a block. */
const STEPS = 4
/** Quieter blocks are silence, in LUFS. */
const ABSOLUTE_GATE = -70
/** Blocks this far below the average of the others are pauses, in LU. */
const RELATIVE_GATE = -10

/** A longer sound is measured in excerpts, spread over all of it. */
const MAX_WHOLE_SECONDS = 600
const EXCERPTS = 20
const EXCERPT_SECONDS = 15
/** Pieces of half a second that the worker sends before the page asks for more. */
const AHEAD = 4
/** Of sound that is measured before the page can do something else. */
const SLICE_SECONDS = 2

/** The loudness that every sound is brought to, about the one of the voices of the app. */
export const TARGET_LUFS = -18
/** Room for the peaks between two samples, in dBFS. */
const MAX_PEAK_DB = -1

interface Biquad {
  b: readonly [number, number, number]
  a: readonly [number, number]
}

/** The two filters of BS.1770, which gives them only at 48 kHz, made for any rate from the same curves. */
function kWeighting(sampleRate: number): [Biquad, Biquad] {
  const head = Math.tan((Math.PI * 1681.974450955533) / sampleRate)
  const headQ = 0.7071752369554196
  const high = 10 ** (3.999843853973347 / 20)
  const middle = high ** 0.4996667741545416
  const headScale = 1 + head / headQ + head ** 2
  const low = Math.tan((Math.PI * 38.13547087602444) / sampleRate)
  const lowQ = 0.5003270373238773
  const lowScale = 1 + low / lowQ + low ** 2
  return [
    {
      b: [
        (high + (middle * head) / headQ + head ** 2) / headScale,
        (2 * (head ** 2 - high)) / headScale,
        (high - (middle * head) / headQ + head ** 2) / headScale
      ],
      a: [(2 * (head ** 2 - 1)) / headScale, (1 - head / headQ + head ** 2) / headScale]
    },
    { b: [1, -2, 1], a: [(2 * (low ** 2 - 1)) / lowScale, (1 - low / lowQ + low ** 2) / lowScale] }
  ]
}

/** Adds up a sound that arrives in pieces, without keeping it. */
export class LoudnessMeter {
  private readonly filters: [Biquad, Biquad]
  private readonly stepLength: number
  /** Two numbers for each filter of each channel. */
  private memory: Float64Array[] = []
  /** Power of the last steps, oldest first. */
  private steps: number[] = []
  private step = { power: 0, count: 0 }
  private readonly blocks: number[] = []
  private total = { power: 0, count: 0 }
  private peak = 0

  constructor(sampleRate: number) {
    this.filters = kWeighting(sampleRate)
    this.stepLength = Math.round((BLOCK_SECONDS / STEPS) * sampleRate)
  }

  add(planes: readonly Float32Array[]): void {
    const [{ length }] = planes
    // One channel comes out of both speakers, so it is as loud as two that are equal
    const weight = planes.length === 1 ? 2 : 1
    for (let from = 0; from < length;) {
      const to = Math.min(length, from + this.stepLength - this.step.count)
      for (const [channel, samples] of planes.entries()) this.step.power += weight * this.powerOf(channel, samples, from, to)
      this.step.count += to - from
      if (this.step.count === this.stepLength) this.endStep()
      from = to
    }
  }

  /** What comes next is not the continuation of what came before. */
  cut(): void {
    this.total.power += this.step.power
    this.total.count += this.step.count
    this.step = { power: 0, count: 0 }
    this.steps = []
    this.memory = []
  }

  /** Null for silence. */
  read(): Pick<AssetMeasures, 'measured_lufs' | 'peak_db'> {
    return { measured_lufs: this.loudness(), peak_db: this.peak > 0 ? Math.max(-200, 20 * Math.log10(this.peak)) : null }
  }

  private loudness(): number | null {
    // A click is shorter than a block, and is heard as well
    const count = this.total.count + this.step.count
    const blocks = this.blocks.length > 0 || count === 0 ? this.blocks : [(this.total.power + this.step.power) / count]
    const heard = blocks.filter((power) => toDb(power) > ABSOLUTE_GATE)
    if (heard.length === 0) return null
    const gate = toDb(average(heard)) + RELATIVE_GATE
    return toDb(average(heard.filter((power) => toDb(power) > gate)))
  }

  private endStep(): void {
    this.total.power += this.step.power
    this.total.count += this.step.count
    this.steps.push(this.step.power)
    this.step = { power: 0, count: 0 }
    if (this.steps.length > STEPS) this.steps.shift()
    if (this.steps.length === STEPS) this.blocks.push(this.steps.reduce((sum, power) => sum + power, 0) / (STEPS * this.stepLength))
  }

  private powerOf(channel: number, samples: Float32Array, from: number, to: number): number {
    const [{ b: [b0, b1, b2], a: [a1, a2] }, { b: [c0, c1, c2], a: [d1, d2] }] = this.filters
    const memory = (this.memory[channel] ??= new Float64Array(4))
    let [x1, x2, y1, y2] = memory
    let { peak } = this
    let power = 0
    for (let i = from; i < to; i++) {
      const sample = samples[i]
      const level = Math.abs(sample)
      if (level > peak) peak = level
      const shelved = b0 * sample + x1
      x1 = b1 * sample - a1 * shelved + x2
      x2 = b2 * sample - a2 * shelved
      const weighted = c0 * shelved + y1
      y1 = c1 * shelved - d1 * weighted + y2
      y2 = c2 * shelved - d2 * weighted
      power += weighted * weighted
    }
    memory.set([x1, x2, y1, y2])
    this.peak = peak
    return power
  }
}

const average = (values: readonly number[]) => values.reduce((sum, value) => sum + value, 0) / values.length

/** The parts of a sound that are measured, in seconds. */
export function excerptsOf({ start, end }: { start: number; end: number }): { from: number; to: number }[] {
  const length = end - start
  if (length <= MAX_WHOLE_SECONDS) return [{ from: start, to: end }]
  const slot = length / EXCERPTS
  return Array.from({ length: EXCERPTS }, (_, i) => {
    const from = start + slot * i + (slot - EXCERPT_SECONDS) / 2
    return { from, to: from + EXCERPT_SECONDS }
  })
}

/**
 * Measures what is heard of an asset, before its volume. A worker reads the file and gives it in small
 * pieces, so the page is never held and the memory does not grow with the file. Of a sound longer than
 * 10 minutes, the peak is the one of the excerpts. Rejects when the file cannot be read.
 */
export async function measureAsset(asset: Measured): Promise<AssetMeasures> {
  const scan = new FileScan()
  try {
    const duration = await scan.open(asset.id)
    let meter: LoudnessMeter | undefined
    for (const { from, to } of excerptsOf(resolveTrim(asset, duration))) {
      await readPieces(scan, from, to, ({ planes, sampleRate }) => {
        meter ??= new LoudnessMeter(sampleRate)
        meter.add(planes)
      })
      meter?.cut()
    }
    return measuresOf(duration, meter)
  } catch (error) {
    // A variant that we do not read may still be one the browser does
    console.warn('[measureAsset]', error)
    return await measureDecoded(asset)
  } finally {
    scan.close()
  }
}

function readPieces(scan: FileScan, from: number, to: number, onPiece: (piece: Chunk) => void): Promise<void> {
  return new Promise((resolve, reject) => {
    const reading = scan.play(from, to, AHEAD, {
      onChunk: (piece) => {
        onPiece(piece)
        reading.more()
      },
      onEnd: resolve,
      onError: () => reject(new Error('The file could not be read to its end'))
    })
  })
}

/** Only for a file short enough to be decoded at once. */
async function measureDecoded(asset: Measured): Promise<AssetMeasures> {
  if ((await readSeconds(assetUrl(asset.id))) > MAX_DECODED_SECONDS) throw new Error(`Asset ${asset.id} is too long to be decoded`)
  const buffer = await AudioEngine.decodeAsset(asset.id)
  const { sampleRate, duration, numberOfChannels } = buffer
  const { start, end } = resolveTrim(asset, duration)
  const planes = Array.from({ length: numberOfChannels }, (_, channel) =>
    buffer.getChannelData(channel).subarray(Math.round(start * sampleRate), Math.round(end * sampleRate)))
  const meter = new LoudnessMeter(sampleRate)
  const slice = SLICE_SECONDS * sampleRate
  for (let from = 0; from < planes[0].length; from += slice) {
    meter.add(planes.map((plane) => plane.subarray(from, from + slice)))
    await new Promise((resolve) => setTimeout(resolve, 0))
  }
  return measuresOf(duration, meter)
}

const measuresOf = (duration: number, meter: LoudnessMeter | undefined): AssetMeasures =>
  ({ duration_ms: Math.round(duration * 1000), measured_lufs: null, peak_db: null, ...meter?.read() })

/** The duration of the whole file in milliseconds, from its metadata. `measureAsset` is the exact one: an MP3 may only give a guess here. */
export async function readDuration({ id }: Pick<Asset, 'id'>): Promise<number> {
  return Math.round((await readSeconds(assetUrl(id))) * 1000)
}

/**
 * The volume, from 0 to 1, that brings a sound to `target` LUFS without a peak over -1 dBFS. The volume
 * only goes down, so a quiet file stays at 1. Null for silence, or for a sound that was not measured.
 */
export function levelVolume({ measured_lufs, peak_db }: Pick<AssetMeasures, 'measured_lufs' | 'peak_db'>, target = TARGET_LUFS): number | null {
  if (measured_lufs === null || peak_db === null) return null
  return 10 ** (Math.min(0, target - measured_lufs, MAX_PEAK_DB - peak_db) / 20)
}
