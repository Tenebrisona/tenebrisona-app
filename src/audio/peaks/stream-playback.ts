import { AudioEngine } from '../AudioEngine'
import { declickLength, declickWeight, followStep, jumpAt } from '../joint'
import { rampTo } from '../ramp'
import type { Chunk, FileScan, Reading } from './FileScan'

/** Pieces of half a second kept ahead of what is heard, for a busy page not to silence a session. */
const AHEAD = 20
/** Room for the first piece to be scheduled in the future. */
const LEAD = 0.05
const STOP_FADE = 0.03
/** Samples at the end of a piece that tell how large its steps are. */
const LAST_STEPS = 256

interface Scheduled {
  source: AudioBufferSourceNode
  /** Time of the AudioContext and of the file. */
  at: number
  time: number
  /** As it is heard. */
  duration: number
}

export interface StreamRange {
  from: number
  /** Where every pass after the first one starts. */
  repeat: number
  end: number
  loop: boolean
  /** 1 is the one of the file. */
  speed?: number
  /**
   * When the first sample is heard, as a time of the AudioContext, for what plays in step with others. What
   * is read too late is then skipped, and not heard later: a stall leaves a hole and never a delay.
   */
  at?: number
}

/** The last sample of a channel, and the largest step before it. */
interface Edge {
  last: number
  step: number
}

/**
 * Plays a part of a file too long to decode, piece by piece, from any point. Unlike a media
 * element, it starts and ends on the exact sample of any file. A loop has no seam: its joint is
 * the one of LoopSplicer.
 */
export function playStream(
  scan: FileScan,
  { from, repeat, end, loop, speed = 1, at: startsAt }: StreamRange,
  destination: AudioNode,
  { onStart, onEndsAt, onEnded, onError, startAt }: {
    onStart: () => void
    /** When a sound that does not loop ends, as a time of the AudioContext. Called again after a stall. */
    onEndsAt?: (time: number) => void
    onEnded: () => void
    onError: () => void
    /** As in SourceOptions. */
    startAt?: (earliest: number) => number | undefined
  }
): { position: () => number; stop: () => void } {
  const ctx = AudioEngine.ctx
  const output = ctx.createGain()
  output.connect(destination)
  const scheduled: Scheduled[] = []
  let edges: Edge[] = []
  let sampleRate = 0
  let next = startsAt ?? 0
  let first = from
  let stopped = false
  let drained = false
  let started = false
  /** The pass was read to its end, and the next one waits for room. */
  let isPassOver = false
  /** Where the reading stopped with an error, to be tried again while there is something to hear. */
  let brokenAt: { time: number; received: number } | null = null
  let reading: Reading

  const schedule = (planes: Float32Array[], time: number) => {
    const buffer = ctx.createBuffer(planes.length, planes[0].length, sampleRate)
    planes.forEach((plane, channel) => buffer.copyToChannel(plane as Float32Array<ArrayBuffer>, channel))
    const source = AudioEngine.createBufferSource(buffer)
    if (speed !== 1) source.playbackRate.value = speed
    source.connect(output)
    // After a stall the clock is ahead of the queue
    const soonest = ctx.currentTime + LEAD
    const at = startsAt === undefined ? Math.max(next, soonest, started ? 0 : (startAt?.(LEAD) ?? 0)) : next
    if (!loop && !drained && at > next) onEndsAt?.(at + (end - time) / speed)
    const piece = { source, at, time, duration: buffer.duration / speed }
    scheduled.push(piece)
    next = at + piece.duration
    source.onended = () => {
      source.disconnect()
      scheduled.splice(scheduled.indexOf(piece), 1)
      if (stopped) return
      if (brokenAt) {
        const { time, received } = brokenAt
        brokenAt = null
        if (scheduled.length > 0) run(time, received)
        else onError()
      } else if (isPassOver) startPass()
      else if (!drained) reading.more()
      else if (scheduled.length === 0) onEnded()
    }
    const missed = Math.max(0, soonest - at)
    // Even one that is wholly missed ends, and its end asks for more
    if (startsAt !== undefined && missed > 0) source.start(soonest, Math.min(missed * speed, buffer.duration))
    else source.start(at)
  }

  /** Turns the jump into these samples into a slope. */
  const join = (planes: Float32Array[]) => {
    const length = declickLength(sampleRate)
    planes.forEach((plane, channel) => {
      const { last, step } = edges[channel] ?? { last: 0, step: 0 }
      const jump = jumpAt(last, step, (i) => plane[i] ?? 0)
      if (jump === 0) return
      for (let i = 0; i < Math.min(length, plane.length); i++) plane[i] += jump * declickWeight(i, length)
    })
  }

  /** `received` counts the pieces of the pass. */
  const run = (begin: number, received = 0) => {
    let readTo = begin
    reading = scan.play(begin, end, AHEAD - scheduled.length, {
      onChunk: ({ time, planes, sampleRate: rate }: Chunk) => {
        if (stopped) return
        sampleRate = rate
        if (received++ === 0) join(planes)
        edges = planes.map(edgeOf)
        readTo = time + planes[0].length / rate
        schedule(planes, time)
        if (!started) {
          started = true
          onStart()
        }
      },
      onEnd: () => {
        if (stopped) return
        // An empty pass would ask again forever
        if (loop && received > 0) {
          isPassOver = true
          startPass()
          return
        }
        drained = true
        if (!started) onStart()
        if (scheduled.length === 0) return onEnded()
        // Silence follows, and a cut may be anywhere in a wave
        const length = declickLength(sampleRate)
        const { time, duration } = scheduled[scheduled.length - 1]
        schedule(edges.map(({ last }) => Float32Array.from({ length }, (_, i) => last * declickWeight(i, length))), time + duration * speed)
      },
      onError: () => {
        if (scheduled.length > 0) brokenAt = { time: readTo, received }
        else onError()
      }
    })
  }

  /** Short passes would otherwise be read much faster than they are heard. */
  const startPass = () => {
    if (scheduled.length >= AHEAD) return
    isPassOver = false
    first = repeat
    run(repeat)
  }

  run(from)

  return {
    position() {
      const now = ctx.currentTime
      const current = scheduled.find(({ at, duration }) => now >= at && now < at + duration)
      return current ? current.time + (now - current.at) * speed : first
    },
    stop() {
      if (stopped) return
      stopped = true
      reading.stop()
      rampTo(output.gain, 0, STOP_FADE)
      for (const { source } of scheduled) source.stop(ctx.currentTime + STOP_FADE)
      setTimeout(() => output.disconnect(), STOP_FADE * 1000 + 50)
    }
  }
}

function edgeOf(plane: Float32Array): Edge {
  let step = 0
  for (let i = Math.max(1, plane.length - LAST_STEPS); i < plane.length; i++) step = followStep(step, plane[i] - plane[i - 1])
  return { last: plane[plane.length - 1], step }
}
