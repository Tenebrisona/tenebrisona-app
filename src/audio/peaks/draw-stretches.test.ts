import { afterEach, expect, it, vi } from 'vitest'
import { FileScan } from './FileScan'
import type { WorkerRequest } from './protocol'

const RATE = 1000

/** A worker with a file of a minute, and a browser that decodes each stretch to its own level. */
function setUp({ damaged = [] as number[] } = {}) {
  const requests: WorkerRequest[] = []
  vi.stubGlobal('Worker', class {
    onmessage: ((event: object) => void) | null = null
    isGone = false
    postMessage(request: WorkerRequest) {
      requests.push(request)
      const reply = request.type === 'open' ? { type: 'opened', duration: 60, sampleRate: RATE, hasStretches: true }
        : request.type === 'stretch' ? { type: 'stretch', id: request.id, stretch: { data: request.from, time: Math.max(0, request.from - 1) } }
          : { type: 'failed', request: request.type, message: 'nothing was decoded' }
      queueMicrotask(() => this.isGone || this.onmessage?.({ data: reply }))
    }
    terminate() {
      this.isGone = true
    }
  })
  vi.stubGlobal('OfflineAudioContext', class {
    async decodeAudioData(from: number) {
      if (damaged.includes(from)) throw new Error('damaged')
      const early = from === 0 ? 0 : RATE
      // What comes before the stretch is wrong, as in a decoder that lacks the frames before
      const samples = new Float32Array(early + 15 * RATE).fill(1, 0, early).fill((from + 15) / 120, early)
      return { numberOfChannels: 1, getChannelData: () => samples }
    }
  })
  return requests
}
afterEach(() => vi.unstubAllGlobals())

it('puts each stretch in its place, without what came before it', async () => {
  setUp()
  const scan = new FileScan()
  await scan.open(1)
  const progress: number[] = []
  let peaks = new Float32Array()
  await scan.peaks(4, (now, done) => {
    peaks = Float32Array.from(now)
    progress.push(done)
  })
  expect([...peaks]).toEqual([0.25, 0.5, 0.75, 1])
  expect(progress.at(-1)).toBe(1)
})

it('draws the rest of a file with a damaged stretch, and rejects one with nothing else', async () => {
  setUp({ damaged: [15] })
  const scan = new FileScan()
  await scan.open(1)
  let peaks = new Float32Array()
  await scan.peaks(4, (now) => (peaks = Float32Array.from(now)))
  expect([...peaks]).toEqual([0.25, 0, 0.75, 1])

  setUp({ damaged: [0, 15, 30, 45] })
  const broken = new FileScan()
  await broken.open(1)
  await expect(broken.peaks(4, () => {})).rejects.toThrow('nothing was decoded')
})

it('stops when the file is closed while the browser decodes', async () => {
  const requests = setUp()
  vi.stubGlobal('navigator', { hardwareConcurrency: 4 })
  const scan = new FileScan()
  await scan.open(1)
  const drawn = scan.peaks(4, () => {})
  await vi.waitFor(() => expect(requests.length).toBe(3))
  // Both answers are here, and both lanes are decoding
  await Promise.resolve()
  scan.close()
  await expect(drawn).rejects.toMatchObject({ name: 'AbortError' })
})
