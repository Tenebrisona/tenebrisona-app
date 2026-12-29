import { AudioEngine } from './AudioEngine'
import { AssetChain, drawShot, moved, NO_DRAW, placed, speedOf } from './asset-chain'
import type { Draw } from './asset-chain'
import { slotOf } from './native-sound-slots'
import { NativeSounds } from './NativeSounds'
import { rampTo } from './ramp'
import { playShapedClip } from './shaped-clip'
import type { SoundHandle } from './sounds'
import { StingerPools } from './StingerPools'
import type { DrawnStinger } from './StingerPools'
import { DEFAULT_ASSET_SOUND } from '../shared/asset-sound'
import { MAX_STING_SECONDS, POOL_SLOTS } from '../shared/psychological'
import type { BoutMoment, StingerPoolId } from '../shared/psychological'
import { NATIVE_SOUND_RULES } from '../shared/native-sounds'
import { SPATIAL_LIFT } from '../shared/spatial'
import type { SpatialMotion } from '../shared/spatial'

/** What the Keeper takes back or stops goes away at once. */
export const CUT_SECONDS = 0.04

/** The end of a sound that is longer than its time. */
const FADE_SECONDS = 1

export interface StingOptions {
  /** How long the sound of the app plays: some of them never end. A file has its own limit. */
  seconds: number
  /** Called once, when it ends by itself. */
  onEnded: () => void
  /** For the Keeper to hear a slot that is turned off. */
  evenIfOff?: boolean
  /** Of a bout. Left out, any sting of the pool may play. */
  moment?: BoutMoment
}

/** What a sting is made of, before anyone plays it. */
export interface DrawnSting {
  poolId: StingerPoolId
  /** Null for a burst of the slot. */
  file: DrawnStinger | null
  /** The table and a phone hear it come from the same side. */
  draw: Draw
}

/** How a sting moves around the head: a file with a way of its own keeps it. */
export function motionOf({ poolId, file }: Pick<DrawnSting, 'poolId' | 'file'>): SpatialMotion {
  if (file) return StingerPools.soundOf(file.id)
  const own = NativeSounds.fileOf(POOL_SLOTS[poolId])
  return own && own.spatial_path !== 'off' ? own : StingerPools.motionOf(poolId)
}

/** The next file of a pool or, without one, a sting of the app or a burst of the slot. Null when they are off, and when none fits the moment. */
export function drawSting(poolId: StingerPoolId, { evenIfOff = false, moment }: Pick<StingOptions, 'evenIfOff' | 'moment'> = {}): DrawnSting | null {
  const file = StingerPools.draw(poolId, moment)
  if (file) return { poolId, file, draw: file.draw }
  if (!evenIfOff && !NativeSounds.config(POOL_SLOTS[poolId]).enabled) return null
  const drawn = StingerPools.drawOfApp(poolId, moment)
  if (!drawn) return null
  const ofApp = drawn === 'slot' ? null : drawn
  const isMoving = motionOf({ poolId, file: ofApp }).spatial_path !== 'off'
  return { poolId, file: ofApp, draw: ofApp?.draw ?? (isMoving ? drawShot(StingerPools.random) : NO_DRAW) }
}

export function playSting(poolId: StingerPoolId, to: AudioNode, options: StingOptions): SoundHandle | null {
  const sting = drawSting(poolId, options)
  return sting && playDrawnSting(sting, to, options)
}

export function playDrawnSting({ poolId, file, draw }: DrawnSting, to: AudioNode, { seconds, onEnded, evenIfOff = false }: StingOptions): SoundHandle {
  if (file) return playStinger(file, to, onEnded)
  const slot = POOL_SLOTS[poolId]
  const own = NativeSounds.fileOf(slot)
  const motion = motionOf({ poolId, file })
  const isMoving = motion.spatial_path !== 'off'
  const start = (input: AudioNode, onEnded: () => void) => NativeSounds.start(slot, input, {
    seconds, evenIfOff, onEnded, ...(isMoving && { draw })
  })
  // A file of the Keeper with a way of its own goes by itself
  if (!isMoving || (own && own.spatial_path !== 'off')) return limited(to, seconds, start, onEnded)

  // An ear lifts the highs, and some slots must stay quiet
  const way = new GainNode(AudioEngine.ctx, { gain: slotOf(slot).peak === null ? 1 : 1 / SPATIAL_LIFT })
  const clip = NativeSounds.clipOf(slot)?.clip
  const length = clip && own && !NATIVE_SOUND_RULES[slot].isLoop ? Math.min(seconds, clip.duration / speedOf(own, NO_DRAW)) : seconds
  let chain: AssetChain | undefined
  return limited(to, seconds, (input, onEnded) => {
    chain = new AssetChain(way, input, placed(moved(DEFAULT_ASSET_SOUND, motion), draw))
    const now = AudioEngine.currentTime
    chain.setFades({ start: now, end: now + length, fadeIn: 0, fadeOut: 0 })
    return start(way, onEnded)
  }, onEnded, () => chain?.disconnect())
}

/** One file of a pool. It follows its volume while it plays. */
export function playStinger({ id, clip, draw }: DrawnStinger, to: AudioNode, onEnded: () => void): SoundHandle {
  const level = new GainNode(AudioEngine.ctx, { gain: StingerPools.volumeOf(id) })
  const unfollow = StingerPools.onChange(() => rampTo(level.gain, StingerPools.volumeOf(id), 0.05))
  return limited(to, MAX_STING_SECONDS, (input, onEnded) => {
    level.connect(input)
    return playShapedClip(level, { clip, sound: StingerPools.soundOf(id), loop: false, draw, onEnded })
  }, onEnded, () => {
    unfollow()
    level.disconnect()
  })
}

/** Fades a sound out at the end of its time, by the clock of the sound, and lets everything go after it. */
function limited(
  to: AudioNode, seconds: number, start: (input: AudioNode, onEnded: () => void) => SoundHandle, onEnded: () => void, onDispose?: () => void
): SoundHandle {
  const envelope = new GainNode(AudioEngine.ctx)
  envelope.connect(to)
  const end = AudioEngine.currentTime + seconds
  envelope.gain.setValueAtTime(1, end - Math.min(FADE_SECONDS, seconds / 2))
  envelope.gain.linearRampToValueAtTime(0, end)

  let isOver = false
  const finish = () => {
    isOver = true
    clearTimeout(timer)
    onDispose?.()
    envelope.disconnect()
  }
  const sound = start(envelope, () => {
    if (isOver) return
    finish()
    onEnded()
  })
  // Late on purpose: the clock of the sound falls behind on a busy computer
  const timer = setTimeout(() => {
    sound.stop(0)
    finish()
    onEnded()
  }, seconds * 1000 + 500)

  return {
    stop(fadeSeconds = 0.4) {
      if (isOver) return
      isOver = true
      clearTimeout(timer)
      sound.stop(fadeSeconds)
      setTimeout(finish, fadeSeconds * 1000 + 600)
    }
  }
}
