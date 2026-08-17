import { AudioEngine } from './AudioEngine'
import { rampTo } from './ramp'
import { MENU_MUSIC_URL } from '../shared/local-audio'

const CROSSFADE = 2
const FADE_IN = 1.5
const FADE_OUT = 1.2
const VOLUME_RAMP = 0.05
/** Closer than this to the end of a fade-out, its sources may already be over. */
const REVIVE_MARGIN = 0.05
/** Going in and out of a screen does not decode the file again. */
const RELEASE_AFTER = 5
const CURVE_POINTS = 65
/** RMS that counts as the loudest: the theme is at about -18 LUFS. */
const FULL_LEVEL = 0.22

const quarterTurn = (shape: (angle: number) => number) =>
  Float32Array.from({ length: CURVE_POINTS }, (_, i) => shape((i / (CURVE_POINTS - 1)) * (Math.PI / 2)))
/** Equal power: the squares of both add up to 1 all the way. */
const RISE = quarterTurn(Math.sin)
const FALL = quarterTurn(Math.cos)

/** `playing` is only what is heard: not while it loads, waits for a gesture or fades out. */
export type MenuMusicStatus = 'unavailable' | 'silent' | 'playing'

/** One time through the file. */
interface Pass {
  source: AudioBufferSourceNode
  gain: GainNode
  startsAt: number
  /** When the beginning of the file would have been heard. */
  origin: number
  endsAt: number
}

interface Playback {
  buffer: AudioBuffer
  /** A short file gets a shorter one, so that three passes never meet. */
  crossfade: number
  fade: GainNode
  volume: GainNode
  meter: AnalyserNode
  passes: Pass[]
  /** Set during the fade-out. */
  stopsAt: number | null
}

/**
 * MenuMusic — the theme of the menu, in a loop, on its own way to the general
 * volume. It is outside the buses, so no effect of the session changes it.
 *
 * The next pass is always scheduled one whole pass ahead and replaced from
 * `onended`, never from a timer: a hidden window delays those by up to a minute.
 */
class MenuMusicClass {
  private static instance: MenuMusicClass
  private isWanted = false
  private volume = 1
  private status: MenuMusicStatus = 'silent'
  private playback: Playback | null = null
  private starting: AbortController | null = null
  private loading: Promise<AudioBuffer | null> | null = null
  private buffer: AudioBuffer | null = null
  private releaseTimer: ReturnType<typeof setTimeout> | undefined
  /** Where the next start continues, in seconds. */
  private position = 0
  private readonly samples = new Float32Array(1024)
  private readonly listeners = new Set<() => void>()

  private constructor() {}

  static getInstance(): MenuMusicClass {
    if (!MenuMusicClass.instance) {
      MenuMusicClass.instance = new MenuMusicClass()
    }
    return MenuMusicClass.instance
  }

  subscribe = (listener: () => void): (() => void) => {
    this.listeners.add(listener)
    return () => this.listeners.delete(listener)
  }

  getStatus = (): MenuMusicStatus => this.status

  /** How loud it is now, from 0 to 1, whatever the volume chosen for it. For what moves with the music. */
  getLevel = (): number => {
    if (!this.playback) return 0
    this.playback.meter.getFloatTimeDomainData(this.samples)
    let power = 0
    for (const sample of this.samples) power += sample * sample
    return Math.min(1, Math.sqrt(power / this.samples.length) / FULL_LEVEL)
  }

  setWanted(isWanted: boolean): void {
    if (isWanted === this.isWanted) return
    this.isWanted = isWanted
    if (isWanted) void this.start()
    else this.stop()
  }

  /** From 0 to 1, before the general volume. */
  setVolume(volume: number): void {
    if (volume === this.volume) return
    this.volume = volume
    if (this.playback) rampTo(this.playback.volume.gain, volume, VOLUME_RAMP)
  }

  private async start(): Promise<void> {
    clearTimeout(this.releaseTimer)
    if (this.revive()) return
    const { signal } = (this.starting = new AbortController())
    const buffer = this.buffer ?? (await this.load())
    if (signal.aborted) return
    if (!buffer) {
      this.setStatus('unavailable')
      return
    }
    await contextRunning(signal)
    if (signal.aborted) return
    this.starting = null
    this.begin(buffer)
  }

  private stop(): void {
    this.starting?.abort()
    this.starting = null
    this.scheduleRelease()
    const { playback } = this
    if (!playback) return
    this.setStatus('silent')
    const now = AudioEngine.currentTime
    // A paused clock would never reach the end of the fade
    const stopsAt = AudioEngine.ctx.state === 'running' ? now + FADE_OUT : now
    this.position = positionAt(playback, stopsAt)
    if (stopsAt === now) {
      this.dispose(playback)
      return
    }
    playback.stopsAt = stopsAt
    rampTo(playback.fade.gain, 0, FADE_OUT)
    playback.passes = playback.passes.filter((pass) => {
      if (pass.startsAt >= stopsAt) {
        silence(pass)
        return false
      }
      pass.source.stop(Math.min(stopsAt, pass.endsAt))
      return true
    })
  }

  /** Takes back a fade-out under way: a second set of sources would be heard over the first. */
  private revive(): boolean {
    const { playback } = this
    if (!playback || playback.stopsAt === null) return false
    if (AudioEngine.ctx.state !== 'running' || AudioEngine.currentTime > playback.stopsAt - REVIVE_MARGIN) {
      this.dispose(playback)
      return false
    }
    playback.stopsAt = null
    // The last stop is the one that counts
    for (const { source, endsAt } of playback.passes) source.stop(endsAt)
    rampTo(playback.fade.gain, 1, FADE_IN)
    this.queueNext(playback)
    this.setStatus('playing')
    return true
  }

  private begin(buffer: AudioBuffer): void {
    const { ctx, bus } = AudioEngine
    const fade = new GainNode(ctx, { gain: 0 })
    const volume = new GainNode(ctx, { gain: this.volume })
    const meter = new AnalyserNode(ctx, { fftSize: this.samples.length })
    fade.connect(volume).connect(bus.masterOutput)
    fade.connect(meter)
    const playback: Playback = {
      buffer, fade, volume, meter, passes: [], stopsAt: null,
      crossfade: Math.min(CROSSFADE, buffer.duration / 3)
    }
    this.playback = playback
    rampTo(fade.gain, 1, FADE_IN)
    this.addPass(playback, ctx.currentTime, this.position)
    this.queueNext(playback)
    this.setStatus('playing')
  }

  private queueNext(playback: Playback): void {
    if (playback.passes.length > 1) return
    const end = playback.passes.at(-1)?.endsAt ?? 0
    this.addPass(playback, Math.max(AudioEngine.currentTime, end - playback.crossfade))
  }

  /** Without `offset`, it rises over the end of the pass before it. */
  private addPass(playback: Playback, startsAt: number, offset?: number): void {
    const { buffer, crossfade, fade, passes } = playback
    const source = AudioEngine.createBufferSource(buffer)
    const gain = new GainNode(AudioEngine.ctx, { gain: offset === undefined ? 0 : 1 })
    const origin = startsAt - (offset ?? 0)
    const pass: Pass = { source, gain, startsAt, origin, endsAt: origin + buffer.duration }
    if (offset === undefined) gain.gain.setValueCurveAtTime(RISE, startsAt, crossfade)
    gain.gain.setValueCurveAtTime(FALL, pass.endsAt - crossfade, crossfade)
    source.connect(gain).connect(fade)
    source.onended = () => {
      silence(pass)
      playback.passes = playback.passes.filter((other) => other !== pass)
      if (playback.stopsAt === null) this.queueNext(playback)
      else if (playback.passes.length === 0) this.dispose(playback)
    }
    source.start(startsAt, offset ?? 0)
    passes.push(pass)
  }

  private dispose(playback: Playback): void {
    playback.passes.forEach(silence)
    playback.passes = []
    playback.fade.disconnect()
    playback.volume.disconnect()
    if (this.playback === playback) this.playback = null
  }

  /** Null when there is no music, or it cannot be read. A start during the load shares it. */
  private load(): Promise<AudioBuffer | null> {
    this.loading ??= readMenuMusic().then((buffer) => {
      this.loading = null
      this.buffer = buffer
      if (!this.isWanted) this.scheduleRelease()
      return buffer
    })
    return this.loading
  }

  /** Decoded, three minutes take about 65 MB. */
  private scheduleRelease(): void {
    clearTimeout(this.releaseTimer)
    this.releaseTimer = setTimeout(() => {
      this.buffer = null
    }, (FADE_OUT + RELEASE_AFTER) * 1000)
  }

  private setStatus(status: MenuMusicStatus): void {
    if (status === this.status) return
    this.status = status
    this.listeners.forEach((listener) => listener())
  }
}

/** Where in the file the newest pass is at `time`, in a loop that ends where the crossfade begins. */
function positionAt({ passes, buffer, crossfade }: Playback, time: number): number {
  const pass = passes.filter(({ startsAt }) => startsAt <= time).at(-1)
  return pass ? (time - pass.origin) % (buffer.duration - crossfade) : 0
}

function silence({ source, gain }: Pass): void {
  source.onended = null
  source.stop()
  source.disconnect()
  gain.disconnect()
}

async function readMenuMusic(): Promise<AudioBuffer | null> {
  try {
    // Asked first, because a failed request shows in the console, and most copies have no music
    if (!(await window.api.hasMenuMusic())) return null
    const response = await fetch(MENU_MUSIC_URL)
    if (!response.ok) throw new Error(`The music of the menu is not available (${response.status})`)
    return await AudioEngine.ctx.decodeAudioData(await response.arrayBuffer())
  } catch (error) {
    console.error('Could not read the music of the menu', error)
    return null
  }
}

/** Chromium may hold the context until the first gesture. Also settles when aborted. */
function contextRunning(signal: AbortSignal): Promise<void> {
  const { ctx } = AudioEngine
  if (ctx.state === 'running') return Promise.resolve()
  return new Promise((resolve) => {
    const waiting = new AbortController()
    const finish = () => {
      waiting.abort()
      resolve()
    }
    // A refusal keeps the listeners, so the next gesture tries again
    const resume = () => void AudioEngine.resume().catch(() => {})
    ctx.addEventListener('statechange', () => {
      if (ctx.state === 'running') finish()
    }, { signal: waiting.signal })
    window.addEventListener('pointerdown', resume, { capture: true, signal: waiting.signal })
    window.addEventListener('keydown', resume, { capture: true, signal: waiting.signal })
    signal.addEventListener('abort', finish, { once: true })
    resume()
  })
}

export const MenuMusic = MenuMusicClass.getInstance()
