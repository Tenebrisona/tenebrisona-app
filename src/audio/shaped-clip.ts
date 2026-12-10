import { AudioEngine } from './AudioEngine'
import { AssetChain, drawShot, NO_DRAW, placed, roomTail, speedOf, volumeOf } from './asset-chain'
import type { Draw } from './asset-chain'
import { playClip } from './sounds'
import type { ClipHandle } from './sounds'
import type { AssetSound } from '../shared/asset-sound'

export interface ShapedClipOptions {
  clip: AudioBuffer
  sound: AssetSound
  loop: boolean
  /** Where a loop goes back to, in seconds of the clip. */
  loopStart?: number
  /** Time of the context. In the past, or left out, it plays now. */
  at?: number
  /** What the jitter drew for this shot. Left out, it draws. A loop has none. */
  draw?: Draw
  onEnded?: () => void
}

/**
 * Plays a file of the Keeper in the place of a sound of the app, with the filter, the
 * pan, the fades and the speed that it has in the editor. `seconds` is how long it takes.
 */
export function playShapedClip(
  to: AudioNode, { clip, sound, loop, loopStart, at = 0, draw = loop ? NO_DRAW : drawShot(Math.random), onEnded }: ShapedClipOptions
): ClipHandle & { seconds: number } {
  const { ctx } = AudioEngine
  const speed = speedOf(sound, draw)
  const seconds = clip.duration / speed
  const start = Math.max(at, AudioEngine.currentTime)
  const input = new GainNode(ctx, { gain: volumeOf({ volume: 1, volume_jitter_db: sound.volume_jitter_db }, draw) })
  const chain = new AssetChain(input, to, placed(sound, draw), { isLoop: loop })
  const echo = roomTail(sound)
  let closing: ReturnType<typeof setTimeout> | undefined
  /** Late on purpose: the clock of the sound falls behind on a busy computer. */
  const closeAfter = (seconds: number, onClosed?: () => void) => {
    clearTimeout(closing)
    closing = setTimeout(() => {
      chain.disconnect()
      onClosed?.()
    }, seconds * 1000)
  }
  chain.setFades({ start, end: loop ? Infinity : start + seconds, fadeIn: sound.fade_in_ms / 1000, fadeOut: sound.fade_out_ms / 1000 })
  const playing = playClip(ctx, input, {
    clip, loop, loopStart, at, speed,
    onEnded: () => {
      // Who waits for the end lets everything go, so the echo comes first
      if (echo > 0) return closeAfter(echo, onEnded)
      chain.disconnect()
      onEnded?.()
    }
  })
  return {
    seconds,
    setSpeed: playing.setSpeed,
    stop(fadeSeconds = 0.4) {
      playing.stop(fadeSeconds)
      chain.hush(fadeSeconds)
      closeAfter(fadeSeconds + 0.5)
    }
  }
}
