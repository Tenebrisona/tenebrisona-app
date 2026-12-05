import { decodeSeekIndex, encodeSeekIndex } from '../../shared/seek-index'
import { decodeTrack } from './decode'
import { openTrack } from './open-track'
import { PeakBuckets } from './peak-buckets'
import type { ByteSource } from './reader'
import type { Track } from './track'
import type { WorkerRequest, WorkerReply } from './protocol'

/** Reads one file for the editor. Terminating the worker is how all of it is cancelled. */

/** Seconds of audio in each piece sent to be played. */
const CHUNK_SECONDS = 0.5
const REPORT_MS = 200

let track: Track | null = null
/** The playback being read; an older one stops when this changes. */
let stream = 0
/** Pieces the page is ready to take. */
let wanted = 0
let resume = () => {}

const post = (reply: WorkerReply, transfer: Transferable[] = []) => self.postMessage(reply, { transfer })

/** The protocol of the app answers ranges, so the file is never whole in memory. */
function assetSource(url: string, size: number): ByteSource {
  return {
    size,
    async read(start, end) {
      const part = await fetch(url, { headers: { Range: `bytes=${start}-${end - 1}` } })
      if (!part.ok) throw new Error(`The file is not available (${part.status})`)
      return new Uint8Array(await part.arrayBuffer())
    }
  }
}

async function open({ url, seekIndexUrl }: Extract<WorkerRequest, { type: 'open' }>): Promise<void> {
  const response = await fetch(seekIndexUrl)
  const known = response.ok ? decodeSeekIndex(await response.arrayBuffer()) : null
  if (!known) throw new Error(`The file is not available (${response.status})`)
  const { stamp, index } = known
  track = await openTrack(assetSource(url, stamp.fileSize), (progress) => post({ type: 'reading', progress }), index)
  const { duration, sampleRate, stretch, seekIndex } = track
  const newIndex = seekIndex && seekIndex !== index ? encodeSeekIndex(stamp, seekIndex) : null
  post({ type: 'opened', duration, sampleRate, hasStretches: stretch !== undefined, newIndex }, newIndex ? [newIndex] : [])
}

async function peaks(count: number): Promise<void> {
  const current = track!
  const buckets = new PeakBuckets(current.duration, count)
  let reported = performance.now()
  let reached = 0
  await decodeTrack(
    current,
    0,
    (time, planes, sampleRate) => {
      buckets.add(time, planes, sampleRate)
      reached = time
    },
    () => {
      const now = performance.now()
      if (now - reported < REPORT_MS) return true
      reported = now
      const values = buckets.read()
      post({ type: 'peaks', peaks: values, progress: Math.min(1, reached / current.duration) }, [values.buffer])
      // Lets the requests to play get in between
      return new Promise((resolve) => setTimeout(resolve, 0, true))
    }
  )
  const values = buckets.read()
  post({ type: 'peaks', peaks: values, progress: 1 }, [values.buffer])
}

async function stretch(id: number, from: number, to: number): Promise<void> {
  const packet = await track!.stretch!(from, to).catch(() => null)
  if (!packet) return post({ type: 'stretch', id, stretch: null })
  const data = packet.data.slice().buffer as ArrayBuffer
  post({ type: 'stretch', id, stretch: { data, time: packet.time } }, [data])
}

/** Sends [from, end) in pieces, one for each the page asked for. */
async function play(id: number, from: number, end: number): Promise<void> {
  let pieces: Float32Array[][] = []
  let frames = 0
  let start = from
  let rate = 0
  /** Everything up to `end` has been decoded. */
  let complete = false
  const flush = () => {
    if (frames === 0) return
    const planes = pieces[0].map((_, channel) => {
      const plane = new Float32Array(frames)
      let at = 0
      for (const piece of pieces) {
        plane.set(piece[channel], at)
        at += piece[channel].length
      }
      return plane
    })
    post({ type: 'chunk', id, time: start, planes, sampleRate: rate }, planes.map((plane) => plane.buffer))
    start += frames / rate
    pieces = []
    frames = 0
    wanted--
  }

  await decodeTrack(
    track!,
    from,
    (time, planes, sampleRate) => {
      // What the decoder still held when another playback began must not use up the pieces that one asked for
      if (stream !== id) return
      // Only what is inside the range: the decoder starts a little before it
      const first = Math.max(0, Math.round((from - time) * sampleRate))
      const last = Math.min(planes[0].length, Math.round((end - time) * sampleRate))
      complete ||= time + planes[0].length / sampleRate >= end
      if (last <= first) return
      if (frames === 0) start = time + first / sampleRate
      rate = sampleRate
      pieces.push(planes.map((plane) => plane.subarray(first, last)))
      frames += last - first
      if (frames >= CHUNK_SECONDS * sampleRate) flush()
    },
    async () => {
      while (stream === id && wanted <= 0) await new Promise<void>((resolve) => (resume = resolve))
      return stream === id && !complete
    }
  )
  if (stream !== id) return
  flush()
  post({ type: 'streamEnd', id })
}

self.onmessage = ({ data }: MessageEvent<WorkerRequest>) => {
  const fail = (error: unknown) => post({ type: 'failed', request: data.type, message: String(error) })
  if (data.type === 'open') open(data).catch(fail)
  else if (data.type === 'peaks') peaks(data.count).catch(fail)
  else if (data.type === 'stretch') stretch(data.id, data.from, data.to).catch(fail)
  else if (data.type === 'play') {
    stream = data.id
    wanted = data.ahead
    resume()
    play(data.id, data.from, data.end).catch(fail)
  } else if (data.type === 'more' && data.id === stream) {
    wanted++
    resume()
  } else if (data.type === 'stop' && data.id === stream) {
    stream = 0
    resume()
  }
}
