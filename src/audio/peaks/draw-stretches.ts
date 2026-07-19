import { PeakBuckets } from './peak-buckets'
import type { FileScan } from './FileScan'
import type { OpenedFile } from './protocol'

/** 5 MB each once decoded, in stereo: several at a time take little memory, and none holds the page to be measured. */
const STRETCH_SECONDS = 15
const MAX_LANES = 6
const REPORT_MS = 200

/**
 * Draws a file cut in stretches, several at a time. The browser decodes a whole stretch in one go, and
 * a decoder that takes one packet at a time spends most of its time going around. Returns false when
 * nothing could be decoded.
 */
export async function drawStretches(
  scan: FileScan,
  { duration, sampleRate }: OpenedFile,
  count: number,
  onPeaks: (peaks: Float32Array, progress: number) => void
): Promise<boolean> {
  // It only decodes, at the rate of the file: nothing is played by it
  const decoder = new OfflineAudioContext(1, 1, sampleRate)
  const buckets = new PeakBuckets(duration, count)
  const total = Math.ceil(duration / STRETCH_SECONDS)
  let next = 0
  let done = 0
  let decoded = 0
  let reported = performance.now()

  async function draw(): Promise<void> {
    while (next < total) {
      const from = next++ * STRETCH_SECONDS
      const { data, time } = await scan.stretch(from, from + STRETCH_SECONDS)
      // A damaged stretch stays flat, and the others are drawn
      const buffer = await decoder.decodeAudioData(data).catch(() => null)
      done++
      if (buffer) {
        decoded++
        // The first frames may need the ones before the stretch
        const first = Math.max(0, Math.round((from - time) * sampleRate))
        const planes = Array.from({ length: buffer.numberOfChannels }, (_, i) => buffer.getChannelData(i).subarray(first))
        buckets.add(from, planes, sampleRate)
      }
      if (done === total || performance.now() - reported < REPORT_MS) continue
      reported = performance.now()
      onPeaks(buckets.read(), done / total)
    }
  }

  const lanes = Math.min(MAX_LANES, Math.max(2, navigator.hardwareConcurrency - 2))
  await Promise.all(Array.from({ length: lanes }, draw))
  if (decoded === 0) return false
  onPeaks(buckets.read(), 1)
  return true
}
