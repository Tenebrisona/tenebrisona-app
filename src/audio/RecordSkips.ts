import { AudioEngine } from './AudioEngine'
import { NativeSounds } from './NativeSounds'
import { slotOf } from './native-sound-slots'
import { rampTo } from './ramp'
import { playShapedClip } from './shaped-clip'
import { between, startLookAhead } from './sounds'
import type { LookAhead, SoundHandle } from './sounds'

const SLOT = 'sanity.vinyl_glitch'
const EDGE = 0.004
/** Without a click, when the skips are given up. */
const CUT_SECONDS = 0.03
/** A long file goes on over the music, which comes back after this. */
const MAX_HOLE_SECONDS = 2

/**
 * RecordSkips — makes the music that goes through it skip like a scratched record.
 *
 * The synthesizer repeats a short piece of the music, by closing a delay on itself.
 * A file of the Keeper takes the place of that repetition: at each skip the music
 * stops, the file plays once, and the music comes back. The recording of the app is only
 * the needle, heard over the repetition.
 */
export class RecordSkips {
  readonly input: GainNode
  readonly output: GainNode
  private readonly dry: GainNode
  private readonly feed: GainNode
  private readonly loop: GainNode
  private readonly wet: GainNode
  private readonly delay: DelayNode
  private schedule: LookAhead | null = null
  private stopFollowing: (() => void) | null = null
  private readonly scratches = new Set<SoundHandle>()

  constructor(ctx: AudioContext) {
    this.input = new GainNode(ctx)
    this.output = new GainNode(ctx)
    this.dry = new GainNode(ctx)
    this.feed = new GainNode(ctx)
    this.loop = new GainNode(ctx, { gain: 0 })
    this.wet = new GainNode(ctx, { gain: 0 })
    this.delay = new DelayNode(ctx, { delayTime: NativeSounds.param(SLOT, 'skip_seconds') })
    this.input.connect(this.dry).connect(this.output)
    this.input.connect(this.feed).connect(this.delay)
    this.delay.connect(this.loop).connect(this.delay)
    this.delay.connect(this.wet).connect(this.output)
  }

  start(evenIfOff = false): void {
    this.stop()
    this.begin(evenIfOff)
    this.stopFollowing = NativeSounds.onChange((id) => {
      if (id !== SLOT) return
      this.drop()
      this.begin(evenIfOff)
    })
  }

  stop(): void {
    this.stopFollowing?.()
    this.stopFollowing = null
    this.drop()
  }

  private begin(evenIfOff: boolean): void {
    const { enabled, dsp_params: { skip_seconds, max_pause_seconds } } = NativeSounds.config(SLOT)
    if (!enabled && !evenIfOff) return
    this.delay.delayTime.value = skip_seconds
    this.schedule = startLookAhead({
      now: () => AudioEngine.currentTime,
      first: AudioEngine.currentTime + 1,
      next: (time) => {
        const isCustom = NativeSounds.fileOf(SLOT) !== null && !NativeSounds.playsRecording(SLOT)
        // Still being read: looks again soon
        if (isCustom && !NativeSounds.clipOf(SLOT)) return time + 0.5
        const scratch = this.scratch(time)
        const seconds = isCustom && scratch !== null ? scratch : this.repeat(time, skip_seconds)
        if (isCustom) flip(this.dry, 1, 0, time, Math.min(seconds, MAX_HOLE_SECONDS))
        return time + seconds + between(Math.random, 1.5, max_pause_seconds)
      }
    })
  }

  /** Gives up the skips that were scheduled ahead or are happening. */
  private drop(): void {
    this.schedule?.stop()
    this.schedule = null
    for (const scratch of this.scratches) scratch.stop(CUT_SECONDS)
    this.scratches.clear()
    rampTo(this.dry.gain, 1, 0.01)
    rampTo(this.feed.gain, 1, 0.01)
    rampTo(this.loop.gain, 0, 0.01)
    rampTo(this.wet.gain, 0, 0.01)
  }

  private get volume(): number {
    return Math.min(NativeSounds.config(SLOT).volume, slotOf(SLOT).maxVolume)
  }

  private repeat(time: number, length: number): number {
    const seconds = length * Math.round(between(Math.random, 2, 7))
    flip(this.dry, 1, 0, time, seconds)
    flip(this.feed, 1, 0, time, seconds)
    flip(this.loop, 0, 1, time, seconds)
    flip(this.wet, 0, this.volume, time, seconds)
    return seconds
  }

  /** Plays the file of the slot, and tells how long it takes. Null when there is none. */
  private scratch(time: number): number | null {
    const file = NativeSounds.clipOf(SLOT)
    const sound = NativeSounds.fileOf(SLOT)
    if (!file || !sound) return null
    const level = new GainNode(AudioEngine.ctx, { gain: this.volume * file.gain })
    level.connect(this.output)
    const playing = playShapedClip(level, {
      clip: file.clip,
      sound,
      loop: false,
      at: time,
      onEnded: () => {
        level.disconnect()
        this.scratches.delete(scratch)
      }
    })
    const scratch: SoundHandle = {
      stop: (fadeSeconds = CUT_SECONDS) => {
        playing.stop(fadeSeconds)
        setTimeout(() => level.disconnect(), fadeSeconds * 1000 + 500)
      }
    }
    this.scratches.add(scratch)
    return playing.seconds
  }
}

/** Goes from one gain to another for some seconds. */
function flip({ gain }: GainNode, usual: number, during: number, time: number, seconds: number): void {
  gain.setValueAtTime(usual, time)
  gain.linearRampToValueAtTime(during, time + EDGE)
  gain.setValueAtTime(during, time + seconds)
  gain.linearRampToValueAtTime(usual, time + seconds + EDGE)
}
