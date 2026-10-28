import { MIN_TRIM_MS, isValidIntro, resolveTrim } from '../shared/trim'
import type { Trim } from '../shared/trim'
import type { Asset } from '../shared/types/investigation.types'

type Looped = Trim & Pick<Asset, 'intro_end_ms'>

/** Seconds of the file. */
export interface LoopRange {
  start: number
  end: number
  /** Where every pass after the first one starts. Without an introduction, the start. */
  repeat: number
}

/** An introduction that is not inside the cut is as none. */
export function hasIntro(asset: Looped): boolean {
  return asset.intro_end_ms !== null && isValidIntro(asset, asset.intro_end_ms)
}

/** As `resolveTrim`, with the introduction. A sound that plays once has none. */
export function resolveLoop(asset: Looped, duration: number, loops: boolean): LoopRange {
  const { start, end } = resolveTrim(asset, duration)
  const repeat = (asset.intro_end_ms ?? 0) / 1000
  // The file may be shorter than when the introduction was saved
  const isInside = loops && hasIntro(asset) && repeat > start && Math.round((end - repeat) * 1000) >= MIN_TRIM_MS
  return { start, end, repeat: isInside ? repeat : start }
}
