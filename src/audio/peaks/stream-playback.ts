import { AudioEngine } from '../AudioEngine'
import { rampTo } from '../ramp'
import type { Chunk, FileScan, Reading } from './FileScan'

/** Pieces of half a second asked for ahead of what is heard. */
const AHEAD = 4
/** Room for the first piece to be scheduled in the future. */
const LEAD = 0.05
const SEAM_FADE = 0.03

interface Scheduled {
  source: AudioBufferSourceNode
  /** Time of the AudioContext and of the file. */
  at: number
  time: number
  duration: number
}

export interface StreamRange {
  from: number
  start: number
  end: number
  loop: boolean
}

/**
 * Plays a part of a file too long to decode, piece by piece, from any point.
 * A loop goes back to the start behind a short fade, as the player of the game does.
 */
export function playStream(
  scan: FileScan,
  { from, start, end, loop }: StreamRange,
  destination: AudioNode,
  { onStart, onEnded, onError }: { onStart: () => void; onEnded: () => void; onError: () => void }
): { position: () => number; stop: () => void } {
  const ctx = AudioEngine.ctx
  const seam = ctx.createGain()
  seam.connect(destination)
  const scheduled: Scheduled[] = []
  let next = 0
  let first = from
  let stopped = false
  let drained = false
  let started = false
  let reading: Reading

  const endIfDone = () => {
    if (drained && scheduled.every(({ at, duration }) => at + duration <= ctx.currentTime) && !stopped) onEnded()
  }

  const run = (begin: number) => {
    let received = 0
    let lastAt = 0
    let lastLength = 0
    const current = scan.play(begin, end, AHEAD, {
      onChunk: ({ time, planes, sampleRate }: Chunk) => {
        if (stopped) return
        const buffer = ctx.createBuffer(planes.length, planes[0].length, sampleRate)
        planes.forEach((plane, channel) => buffer.copyToChannel(plane as Float32Array<ArrayBuffer>, channel))
        const source = AudioEngine.createBufferSource(buffer)
        source.connect(seam)
        // After a stall the clock is ahead of the queue
        const at = Math.max(next, ctx.currentTime + LEAD)
        if (received++ === 0 && loop && started) {
          seam.gain.setValueAtTime(0, at)
          seam.gain.linearRampToValueAtTime(1, at + SEAM_FADE)
        }
        const piece = { source, at, time, duration: buffer.duration }
        scheduled.push(piece)
        next = at + buffer.duration
        lastAt = at
        lastLength = buffer.duration
        source.onended = () => {
          source.disconnect()
          scheduled.splice(scheduled.indexOf(piece), 1)
          if (stopped) return
          current.more()
          endIfDone()
        }
        source.start(at)
        if (!started) {
          started = true
          onStart()
        }
      },
      onEnd: () => {
        if (stopped) return
        // An empty pass would ask again forever
        if (loop && received > 0) {
          const fade = Math.min(SEAM_FADE, lastLength)
          seam.gain.setValueAtTime(1, lastAt + lastLength - fade)
          seam.gain.linearRampToValueAtTime(0, lastAt + lastLength)
          first = start
          run(start)
        } else {
          drained = true
          if (!started) onStart()
          endIfDone()
        }
      },
      onError
    })
    reading = current
  }

  run(from)

  return {
    position() {
      const now = ctx.currentTime
      const current = scheduled.find(({ at, duration }) => now >= at && now < at + duration)
      return current ? current.time + (now - current.at) : first
    },
    stop() {
      if (stopped) return
      stopped = true
      reading.stop()
      const until = ctx.currentTime + SEAM_FADE
      rampTo(seam.gain, 0, SEAM_FADE)
      for (const { source } of scheduled) source.stop(until)
      setTimeout(() => seam.disconnect(), SEAM_FADE * 1000 + 50)
    }
  }
}
