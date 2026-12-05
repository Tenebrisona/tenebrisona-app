import type { FiniteOptions, SoundHandle } from './types'

const STOP_FADE = 0.4
const MIN_FADE = 0.01
const LOOP_FADE_IN = 0.3
const CLICK_FREE = 0.003

export interface ClipOptions extends FiniteOptions {
  clip: AudioBuffer
  /** Repeats until it is stopped. */
  loop: boolean
  /** Where the next passes start, in seconds of the clip. The first one plays all of it. */
  loopStart?: number
  /** Time of the context. In the past, or left out, it plays now. */
  at?: number
  /** 1 is the speed of the file. */
  speed?: number
}

export interface ClipHandle extends SoundHandle {
  /** `speed` is a multiple of the one that it started with. */
  setSpeed(speed: number, seconds: number): void
}

/** Plays a decoded file as the synthesizers play: it ends and stops in the same way. */
export function playClip(ctx: BaseAudioContext, destination: AudioNode, { clip, loop, loopStart = 0, at = 0, speed = 1, onEnded }: ClipOptions): ClipHandle {
  const source = ctx.createBufferSource()
  source.buffer = clip
  source.loop = loop
  if (loop && loopStart > 0) Object.assign(source, { loopStart, loopEnd: clip.duration })
  source.playbackRate.value = speed
  const fade = ctx.createGain()
  source.connect(fade).connect(destination)
  const start = Math.max(at, ctx.currentTime)
  fade.gain.setValueAtTime(0, start)
  fade.gain.linearRampToValueAtTime(1, start + (loop ? LOOP_FADE_IN : CLICK_FREE))

  let isOver = false
  const dispose = () => {
    source.onended = null
    source.disconnect()
    fade.disconnect()
  }
  source.onended = () => {
    dispose()
    if (isOver) return
    isOver = true
    onEnded?.()
  }
  source.start(start)

  return {
    setSpeed(factor, seconds) {
      if (isOver) return
      const now = ctx.currentTime
      const { playbackRate } = source
      playbackRate.cancelScheduledValues(now)
      playbackRate.setValueAtTime(playbackRate.value, now)
      playbackRate.linearRampToValueAtTime(speed * factor, now + Math.max(MIN_FADE, seconds))
    },
    stop(fadeSeconds = STOP_FADE) {
      if (isOver) return
      isOver = true
      // A paused clock would never reach the end of the fade
      if (ctx.state !== 'running') {
        source.stop()
        dispose()
        return
      }
      const now = ctx.currentTime
      const end = now + Math.max(MIN_FADE, fadeSeconds)
      const { gain } = fade
      // Still to come: it has no level to fall from
      const level = now < start ? 0 : gain.value
      gain.cancelScheduledValues(now)
      gain.setValueAtTime(level, now)
      gain.linearRampToValueAtTime(0, end)
      source.stop(end)
    }
  }
}
