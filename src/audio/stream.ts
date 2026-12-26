import { AudioEngine } from './AudioEngine'
import { speedOf } from './asset-chain'
import { hasIntro, resolveLoop } from './loop-range'
import { command, loadSplicer, releaseMedia, returnSlot, takeSlot } from './stream-slots'
import { assetUrl } from '../shared/local-audio'
import { isTrimmed } from '../shared/trim'
import type { Asset } from '../shared/types/investigation.types'
import type { ReadPosition } from './AssetSource'
import type { SplicerEvent } from './LoopSplicer'

export interface StreamOptions {
  signal: AbortSignal
  loops: boolean
  onError: () => void
  onEnded?: () => void
  from?: number
  /** As in SourceOptions. */
  speed?: number
  onEndsAt?: (time: number) => void
  /** As in SourceOptions. */
  startAt?: (earliest: number) => number | undefined
}

/** The next pass starts this long before it is heard, and must fit in the recording of the splicer. */
const LEAD = 1.2
/** Its file opens before that. */
const PREPARE = 10
/** Between two tries to open the next pass. */
const RETRY = 0.5
/** For the splicer to be sure that the last pass is over. */
const SETTLE = 0.2
/** How far the clock of an element may be from its sound. After a seek, MP3 also has a short silence. */
const START_TOLERANCE = 0.005
const SEEK_TOLERANCE = 0.1
/** After a seek, MP3 and Vorbis need some frames to sound right. */
const PREROLL = 0.1
/** Vorbis and Opus files declare a few samples more than they have. */
const PADDING = 256
/** After a seek, MP3 and Vorbis are this many seconds ahead of the clock, at most. */
const SEEK_ERROR = 0.05
/** One reading of the clock of an element may be 10 ms wrong, so the start of a loop takes the middle one of these. */
const CLOCK_READINGS = 9
const READING_INTERVAL_MS = 50
/** Fewer do not tell which one is wrong. */
const MIN_READINGS = 3
/** A shorter stop is an error of the clock. */
const MIN_STALL = 0.02
/** A start waits for about 0.05 s, and for more than 1 s when something else takes the whole computer. */
const READY_TIMEOUT_MS = 2000
/** The next pass has only LEAD to start, and was opened long before it. */
const NEXT_READY_TIMEOUT_MS = 800
/** The end of a file is known this late. If it is further from the declared one, the file was wrong. */
const DURATION_ERROR = 0.3
/** A sound that is still heard this long after its end is longer than its file declared. */
const OVERTIME = 1
/** An element takes about this long from being asked to play to being heard. */
const START_LATENCY = 0.15
/** An element that must start on time plays this long before, and the splicer holds it until then. */
const HEAD_START = 0.6
const PADDED = /\.(ogg|oga|opus|webm)$/i

interface Pass {
  /** Position in the file of the first sample that is heard. */
  from: number
  /** Counts the times it was asked to play: one that was given up must not go on with a newer one. */
  turn: number
  /** Asked to play, for the timer and the gap not to start it twice. */
  isOn: boolean
  isReady: boolean
  isStalled: boolean
  /** When its first sample arrived, in frames. */
  arrival: number
  onArmed: (() => void) | null
}

/**
 * Plays a file as it is read, inside its cut points. Its loop has no seam: see LoopSplicer.
 * The element itself plays at another speed, so what the splicer records and counts is what is heard,
 * and the joint is as exact as at the speed of the file. The speed cannot change on the way: nobody
 * tells on which sample an element obeys, and the next joint would miss by that much.
 */
export async function streamAsset(
  asset: Asset,
  destination: AudioNode,
  { signal, loops, onError, onEnded, from, speed = speedOf(asset), onEndsAt, startAt }: StreamOptions
): Promise<ReadPosition> {
  await loadSplicer()
  signal.throwIfAborted()

  const { sampleRate } = AudioEngine.ctx
  /** Frames that are heard for each second of the file. */
  const rate = sampleRate / speed
  const url = assetUrl(asset.id)
  const isWhole = asset.end_ms === null
  /** Better than what the file declares, once it was played to its end. */
  let realDuration: number | null = null
  let heard = 0
  let delay = 0
  /** When the pass that is heard ends, on the audio clock. */
  let endsAt = Infinity
  let held: { start: number; at: number; length: number } | null = null
  let isNextPrepared = false
  /** The last pass is over and nothing follows it. */
  let isGap = false
  let timer: ReturnType<typeof setTimeout> | undefined
  let hasStarted = false

  const newPass = (): Pass => ({ from: 0, turn: 0, isOn: false, isReady: false, isStalled: false, arrival: 0, onArmed: null })
  const passes: [Pass, Pass] = [newPass(), newPass()]
  const slot = takeSlot(destination, handle)
  const { elements } = slot
  signal.addEventListener(
    'abort',
    () => {
      clearTimeout(timer)
      // No answer comes anymore
      for (const { onArmed } of passes) onArmed?.()
      returnSlot(slot)
    },
    { once: true }
  )

  const cut = (input: number) => resolveLoop(asset, realDuration ?? elements[input].duration, loops)
  const lengthOf = (input: number) => Math.round((cut(input).end - passes[input].from) * rate)
  /** When the first sample of the pass arrived, as far as the element knows. */
  const arrivalOf = (input: number) =>
    Math.round(AudioEngine.currentTime * sampleRate - (elements[input].currentTime - passes[input].from) * rate)
  const fail = () => {
    if (!signal.aborted) onError()
  }

  /** For a sound that plays once. If it goes on after that, it has no known end anymore. */
  const tellEnd = () => {
    if (loops || !onEndsAt) return
    clearTimeout(timer)
    const end = (passes[0].arrival + lengthOf(0) + delay) / sampleRate
    if (!Number.isFinite(end)) return onEndsAt(Infinity)
    onEndsAt(end)
    timer = setTimeout(() => onEndsAt(Infinity), Math.max(0, end - AudioEngine.currentTime + OVERTIME) * 1000)
  }

  const prerollOf = (position: number) => Math.min(position, PREROLL)

  function open(input: number): void {
    const element = elements[input]
    if (element.src) return
    // Reading another file brings the default speed back
    if (element.defaultPlaybackRate !== speed) {
      element.defaultPlaybackRate = speed
      element.preservesPitch = speed === 1
    }
    element.src = url
  }

  async function play(input: number, position: number): Promise<void> {
    const element = elements[input]
    const pass = passes[input]
    pass.from = position
    pass.isOn = true
    pass.isReady = pass.isStalled = false
    const turn = ++pass.turn
    const isGivenUp = () => !pass.isOn || pass.turn !== turn
    await untilReady(element, signal, hasStarted ? NEXT_READY_TIMEOUT_MS : READY_TIMEOUT_MS)
    signal.throwIfAborted()
    if (isGivenUp()) return
    const at = hasStarted ? undefined : startAt?.(START_LATENCY)
    if (at !== undefined) await until(at - HEAD_START, signal)
    const armed = new Promise<void>((resolve) => (pass.onArmed = resolve))
    command(slot, { type: 'arm', input })
    await armed
    signal.throwIfAborted()
    if (isGivenUp()) return
    await element.play()
    signal.throwIfAborted()
    pass.isReady = true
    pass.arrival = arrivalOf(input)
    const { start, repeat } = cut(input)
    const isFromStart = position === start || position === repeat
    const preroll = Math.round(prerollOf(position) * rate)
    command(slot, {
      type: 'play',
      input,
      frame: pass.arrival - preroll,
      // A track that plays once ends when its file does, whatever it declared
      length: isWhole && !loops ? Infinity : lengthOf(input),
      tolerance: Math.round((position > 0 ? SEEK_TOLERANCE : START_TOLERANCE) * Math.max(rate, sampleRate)),
      preroll,
      // The introduction is not part of what repeats
      fromStart: position === repeat,
      toFileEnd: isWhole,
      padding: isFromStart ? (PADDED.test(asset.file_path ?? '') ? Math.round(PADDING / speed) : 0) : Math.round(SEEK_ERROR * rate),
      once: !loops,
      speed,
      notBefore: at === undefined ? undefined : Math.round(at * sampleRate)
    })
    if (loops && isFromStart) void correctArrival(input, preroll)
  }

  /** The splicer has until the next joint to know whether the file starts with silence. */
  async function correctArrival(input: number, preroll: number): Promise<void> {
    const pass = passes[input]
    const { turn, arrival } = pass
    const readings = [arrival]
    while (readings.length < CLOCK_READINGS) {
      await new Promise((resolve) => setTimeout(resolve, READING_INTERVAL_MS))
      // After a stall, the splicer already has another arrival
      if (signal.aborted || pass.turn !== turn || pass.isStalled || pass.arrival !== arrival) return
      // A short loop is over before all the readings, and repeats what the splicer recorded
      if (held || elements[input].paused) break
      readings.push(arrivalOf(input))
    }
    if (readings.length < MIN_READINGS) return
    pass.arrival = readings.sort((a, b) => a - b)[readings.length >> 1]
    command(slot, { type: 'arrival', input, frame: pass.arrival - preroll })
  }

  const stopPass = (input: number) => Object.assign(passes[input], { isOn: false, isReady: false })

  const playNext = () => {
    const input = 1 - heard
    if (passes[input].isOn) return
    prepareNext()
    play(input, cut(heard).repeat).catch(() => failNext(input))
  }

  /** The current pass still plays, so the next one has until the joint to work. */
  function failNext(input: number): void {
    // A held loop took the elements away, on purpose
    if (signal.aborted || held || input === heard) return
    if (isGap) return fail()
    stopPass(input)
    isNextPrepared = false
    releaseMedia(elements[input])
    schedule(RETRY)
  }

  function prepareNext(): void {
    if (isNextPrepared) return
    isNextPrepared = true
    const input = 1 - heard
    open(input)
    elements[input].pause()
    const { repeat } = cut(heard)
    elements[input].currentTime = repeat - prerollOf(repeat)
  }

  /** Follows the audio clock again each time, because the end can move. */
  function schedule(minimum = 0): void {
    clearTimeout(timer)
    if (!loops || held || endsAt === Infinity) return
    const remaining = endsAt - AudioEngine.currentTime
    if (minimum === 0) {
      if (!passes[1 - heard].isOn) elements[1 - heard].pause()
      if (remaining <= LEAD) return playNext()
      if (remaining <= PREPARE) prepareNext()
    }
    const wait = remaining - (remaining <= PREPARE ? LEAD : PREPARE)
    timer = setTimeout(() => schedule(), Math.max(wait, minimum, 0.005) * 1000)
  }

  function setLength(input: number): void {
    const length = lengthOf(input)
    command(slot, { type: 'length', input, length })
    if (input !== heard) return
    endsAt = (arrivalOf(input) + length + delay) / sampleRate
    schedule()
  }

  function handle(event: SplicerEvent): void {
    switch (event.type) {
      case 'armed':
        passes[event.input].onArmed?.()
        break
      case 'pass': {
        heard = event.input
        delay = event.delay
        endsAt = event.end / sampleRate
        isNextPrepared = isGap = false
        schedule(SETTLE)
        // The pass that was heard until now, if there was one
        stopPass(1 - heard)
        tellEnd()
        break
      }
      case 'held':
        clearTimeout(timer)
        held = { start: cut(heard).repeat, at: event.frame / sampleRate, length: event.length / sampleRate }
        elements.forEach(releaseMedia)
        break
      case 'gap':
        isGap = true
        playNext()
        break
      case 'longer':
        heard = event.input
        endsAt = Infinity
        clearTimeout(timer)
        elements[1 - heard].pause()
        Object.assign(passes[heard], { isOn: true, isReady: true })
        stopPass(1 - heard)
        isNextPrepared = false
        break
      case 'length':
        realDuration = passes[event.input].from + event.length / rate
        if (event.input !== heard) break
        endsAt = AudioEngine.currentTime
        schedule()
        break
      case 'end':
        onEnded?.()
    }
  }

  elements.forEach((element, input) => {
    const pass = passes[input]
    const listen = (type: string, listener: () => void) => element.addEventListener(type, listener, { signal })
    listen('error', () => {
      // Before that, the promise of `streamAsset` reports it
      if (!hasStarted) return
      if (input === heard) fail()
      else failNext(input)
    })
    listen('waiting', () => {
      if (pass.isReady) pass.isStalled = true
    })
    listen('playing', () => {
      if (!pass.isReady || !pass.isStalled) return
      pass.isStalled = false
      const frame = arrivalOf(input)
      // The clock of the element is not that exact: nothing was lost
      if (Math.abs(frame - pass.arrival) < MIN_STALL * sampleRate) return
      pass.arrival = frame
      command(slot, { type: 'moved', input, frame })
      if (input !== heard) return
      endsAt = (frame + lengthOf(input) + delay) / sampleRate
      schedule()
      tellEnd()
    })
    // The length of some files is only a guess, which gets better as they are read
    listen('durationchange', () => {
      if (pass.isReady) tellEnd()
    })
    listen('ended', () => {
      if (!pass.isReady) return
      // The element jumps to the declared end, so only the audio clock tells
      const played = (AudioEngine.currentTime * sampleRate - pass.arrival) / sampleRate
      const isRight = Math.abs((cut(input).end - pass.from) / speed - played) < DURATION_ERROR
      if (!isRight || (input === heard && endsAt === Infinity)) command(slot, { type: 'ended', input })
    })
  })

  /** Some recordings do not declare a duration: seeking past the end makes the browser find it. */
  function findDuration(): void {
    const element = elements[1]
    const found = new AbortController()
    open(1)
    element.addEventListener('loadedmetadata', () => (element.currentTime = Number.MAX_SAFE_INTEGER), {
      once: true,
      signal: AbortSignal.any([signal, found.signal])
    })
    element.addEventListener(
      'durationchange',
      () => {
        if (!Number.isFinite(element.duration)) return
        found.abort()
        realDuration = element.duration
        setLength(0)
      },
      { signal: AbortSignal.any([signal, found.signal]) }
    )
  }

  open(0)
  if (isTrimmed(asset) || (loops && hasIntro(asset))) await metadataOf(elements[0], signal)
  const position = isTrimmed(asset) ? Math.min(Math.max(from ?? 0, cut(0).start), cut(0).end) : (from ?? 0)
  // Before the metadata arrives, this sets where playback will start.
  if (position > 0) elements[0].currentTime = position - prerollOf(position)
  await play(0, position)
  hasStarted = true
  if (loops && !Number.isFinite(elements[0].duration)) findDuration()
  tellEnd()

  const read = () => {
    if (held) return held.start + (Math.max(AudioEngine.currentTime - held.at, 0) % held.length) * speed
    const { start, end } = cut(heard)
    // The element may be over while its last second is still to be heard, so the audio clock tells
    const position = endsAt === Infinity
      ? elements[heard].currentTime - delay / rate
      : end - (endsAt - AudioEngine.currentTime) * speed
    return Math.min(Math.max(position, start), end)
  }
  return Object.assign(read, { range: () => cut(heard) })
}

/** Waits for a time of the AudioContext. */
async function until(time: number, signal: AbortSignal): Promise<void> {
  const seconds = time - AudioEngine.currentTime
  if (seconds > 0) {
    await new Promise<void>((resolve) => {
      const timer = setTimeout(resolve, seconds * 1000)
      signal.addEventListener('abort', () => {
        clearTimeout(timer)
        resolve()
      }, { once: true })
    })
  }
  signal.throwIfAborted()
}

/**
 * An element may start with a few milliseconds decoded and then give silence until its decoder catches up. That
 * falls in the preroll, where nobody hears it, but the pass is counted from the wrong sample and its joint loses
 * as much sound. After the timeout it starts anyway: a late sound is better than none.
 */
function untilReady(element: HTMLAudioElement, signal: AbortSignal, timeout: number): Promise<void> {
  if (element.error || element.readyState >= element.HAVE_ENOUGH_DATA) return Promise.resolve()
  return new Promise((resolve) => {
    const done = new AbortController()
    const finish = () => {
      clearTimeout(timer)
      done.abort()
      resolve()
    }
    const timer = setTimeout(finish, timeout)
    // `play` tells what went wrong
    for (const type of ['canplaythrough', 'error']) element.addEventListener(type, finish, { signal: done.signal })
    signal.addEventListener('abort', finish, { signal: done.signal })
  })
}

export function metadataOf(element: HTMLAudioElement, signal: AbortSignal): Promise<void> {
  return new Promise((resolve, reject) => {
    signal.throwIfAborted()
    signal.addEventListener('abort', () => reject(signal.reason), { once: true })
    element.addEventListener('loadedmetadata', () => resolve(), { once: true, signal })
    element.addEventListener('error', () => reject(new Error(`${element.src} cannot be played`)), { once: true, signal })
  })
}
