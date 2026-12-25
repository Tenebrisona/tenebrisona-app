import { AudioEngine } from './AudioEngine'
import { AssetChain, drawShot, NO_DRAW, placed, speedOf, volumeOf } from './asset-chain'
import { playClip } from './sounds'
import type { SoundHandle } from './sounds'
import type { AssetSound } from '../shared/asset-sound'

export interface ShapedClipOptions {
  clip: AudioBuffer
  sound: AssetSound
  loop: boolean
  /** Where a loop goes back to, in seconds. What comes before it plays once. */
  loopStart?: number
  /** Time of the context. In the past, or left out, it plays now. */
  at?: number
  /** From 0 to 1, for what changes at each shot. */
  random?: () => number
  onEnded?: () => void
}

/**
 * Plays a file of the Keeper in the place of a sound of the app, with the filter, the
 * pan, the fades and the speed that it has in the editor. `seconds` is how long it takes.
 */
export function playShapedClip(
  to: AudioNode, { clip, sound, loop, loopStart, at = 0, random = Math.random, onEnded }: ShapedClipOptions
): SoundHandle & { seconds: number } {
  const { ctx } = AudioEngine
  const draw = loop ? NO_DRAW : drawShot(random)
  const speed = speedOf(sound, draw)
  const seconds = clip.duration / speed
  const start = Math.max(at, AudioEngine.currentTime)
  const input = new GainNode(ctx, { gain: volumeOf({ volume: 1, volume_jitter_db: sound.volume_jitter_db }, draw) })
  const chain = new AssetChain(input, to, placed(sound, draw))
  chain.setFades({ start, end: loop ? Infinity : start + seconds, fadeIn: sound.fade_in_ms / 1000, fadeOut: sound.fade_out_ms / 1000 })
  const playing = playClip(ctx, input, {
    clip, loop, loopStart, at, speed,
    onEnded: () => {
      chain.disconnect()
      onEnded?.()
    }
  })
  return {
    seconds,
    stop(fadeSeconds = 0.4) {
      playing.stop(fadeSeconds)
      // Late on purpose: the clock of the sound falls behind on a busy computer
      setTimeout(() => chain.disconnect(), fadeSeconds * 1000 + 500)
    }
  }
}
