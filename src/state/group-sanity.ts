import type { SanityThreshold } from '../shared/types/audio.types'
import type { GroupSanityMode, Mind } from '../shared/types/sanity.types'

export interface GroupSanity {
  /** Whole points; null when nobody counts. */
  sanity: number | null
  threshold: SanityThreshold
}

export function thresholdFromSanity(sanity: number): SanityThreshold {
  throw new Error(`not implemented: ${sanity}`)
}

export function groupSanity(minds: Mind[], mode: GroupSanityMode): GroupSanity {
  throw new Error(`not implemented: ${minds.length} ${mode}`)
}
