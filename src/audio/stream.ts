import { AudioEngine } from './AudioEngine'
import { command, loadSplicer, releaseMedia, returnSlot, takeSlot } from './stream-slots'
import { assetUrl } from '../shared/local-audio'
import { isTrimmed, resolveTrim } from '../shared/trim'
import type { Asset } from '../shared/types/investigation.types'
import type { SplicerEvent } from './LoopSplicer'

export interface StreamOptions {
  signal: AbortSignal
  loops: boolean
  onError: () => void
  onEnded?: () => void
  from?: number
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
/** A shorter stop is an error of the clock. */
const MIN_STALL = 0.02
/** The end of a file is known this late. If it is further from the declared one, the file was wrong. */
const DURATION_ERROR = 0.3
const PADDED = /\.(ogg|oga|opus|webm)$/i

interface Pass {
  /** Position in the file of the first sample that is heard. */
  from: number
  /** Asked to play, for the timer and the gap not to start it twice. */
  isOn: boolean
  isReady: boolean
  isStalled: boolean
  /** When its first sample arrived, in frames. */
  arrival: number
  onArmed: (() => void) | null
}

/** Plays a file as it is read, inside its cut points. Its loop has no seam: see LoopSplicer. */
export async function streamAsset(
  asset: Asset,
  destination: AudioNode,
  { signal, loops, onError, onEnded, from }: StreamOptions
): Promise<() => number> {
  await loadSplicer()
  signal.throwIfAborted()

  const { sampleRate } = AudioEngine.ctx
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

  const newPass = (): Pass => ({ from: 0, isOn: false, isReady: false, isStalled: false, arrival: 0, onArmed: null })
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

  const cut = (input: number) => resolveTrim(asset, realDuration ?? elements[input].duration)
  const lengthOf = (input: number) => Math.round((cut(input).end - passes[input].from) * sampleRate)
  /** When the first sample of the pass arrived, as far as the element knows. */
  const arrivalOf = (input: number) =>
    Math.round((AudioEngine.currentTime - (elements[input].currentTime - passes[input].from)) * sampleRate)
  const fail = () => {
    if (!signal.aborted) onError()
  }

  const prerollOf = (position: number) => Math.min(position, PREROLL)

  function open(input: number): void {
    const element = elements[input]
    if (!element.src) element.src = url
  }

  async function play(input: number, position: number): Promise<void> {
    const element = elements[input]
    const pass = passes[input]
    pass.from = position
    pass.isOn = true
    pass.isReady = pass.isStalled = false
    const armed = new Promise<void>((resolve) => (pass.onArmed = resolve))
    command(slot, { type: 'arm', input })
    await armed
    signal.throwIfAborted()
    await element.play()
    signal.throwIfAborted()
    pass.isReady = true
    pass.arrival = arrivalOf(input)
    const isFromStart = position === cut(input).start
    const preroll = Math.round(prerollOf(position) * sampleRate)
    command(slot, {
      type: 'play',
      input,
      frame: pass.arrival - preroll,
      // A track that plays once ends when its file does, whatever it declared
      length: isWhole && !loops ? Infinity : lengthOf(input),
      tolerance: Math.round((position > 0 ? SEEK_TOLERANCE : START_TOLERANCE) * sampleRate),
      preroll,
      fromStart: isFromStart,
      toFileEnd: isWhole,
      padding: isFromStart ? (PADDED.test(asset.file_path ?? '') ? PADDING : 0) : Math.round(SEEK_ERROR * sampleRate),
      once: !loops
    })
  }

  const stopPass = (input: number) => Object.assign(passes[input], { isOn: false, isReady: false })

  const playNext = () => {
    const input = 1 - heard
    if (passes[input].isOn) return
    prepareNext()
    play(input, cut(heard).start).catch(() => failNext(input))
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
    const { start } = cut(heard)
    elements[input].currentTime = start - prerollOf(start)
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
        break
      }
      case 'held':
        clearTimeout(timer)
        held = { start: cut(heard).start, at: event.frame / sampleRate, length: event.length / sampleRate }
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
        realDuration = passes[event.input].from + event.length / sampleRate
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
    })
    listen('ended', () => {
      if (!pass.isReady) return
      // The element jumps to the declared end, so only the audio clock tells
      const played = (AudioEngine.currentTime * sampleRate - pass.arrival) / sampleRate
      const isRight = Math.abs(cut(input).end - pass.from - played) < DURATION_ERROR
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

  let hasStarted = false
  open(0)
  if (isTrimmed(asset)) await metadataOf(elements[0], signal)
  const position = isTrimmed(asset) ? Math.min(Math.max(from ?? 0, cut(0).start), cut(0).end) : (from ?? 0)
  // Before the metadata arrives, this sets where playback will start.
  if (position > 0) elements[0].currentTime = position - prerollOf(position)
  await play(0, position)
  hasStarted = true
  if (loops && !Number.isFinite(elements[0].duration)) findDuration()

  return () => {
    if (held) return held.start + (Math.max(AudioEngine.currentTime - held.at, 0) % held.length)
    const { start, end } = cut(heard)
    // The element may be over while its last second is still to be heard, so the audio clock tells
    const position = endsAt === Infinity
      ? elements[heard].currentTime - delay / sampleRate
      : end - (endsAt - AudioEngine.currentTime)
    return Math.min(Math.max(position, start), end)
  }
}

export function metadataOf(element: HTMLAudioElement, signal: AbortSignal): Promise<void> {
  return new Promise((resolve, reject) => {
    signal.throwIfAborted()
    signal.addEventListener('abort', () => reject(signal.reason), { once: true })
    element.addEventListener('loadedmetadata', () => resolve(), { once: true, signal })
    element.addEventListener('error', () => reject(new Error(`${element.src} cannot be played`)), { once: true, signal })
  })
}
