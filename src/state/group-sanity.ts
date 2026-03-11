import type { SanityThreshold } from '../shared/types/audio.types'
import type { GroupSanityMode, Mind } from '../shared/types/sanity.types'

export interface GroupSanity {
  /** Whole points; null when nobody counts. */
  sanity: number | null
  threshold: SanityThreshold
}

export function thresholdFromSanity(sanity: number): SanityThreshold {
  if (sanity >= 50) return 'normal'
  if (sanity >= 20) return 'stressed'
  if (sanity >= 10) return 'broken'
  return 'abyss'
}

export function groupSanity(minds: Mind[], mode: GroupSanityMode): GroupSanity {
  // The permanently insane are no longer player characters.
  const values = minds.filter((mind) => mind.phase.name !== 'permanent').map((mind) => mind.sanity)
  if (values.length === 0) return { sanity: null, threshold: 'normal' }

  const value =
    mode === 'worst'
      ? Math.min(...values)
      : Math.round(values.reduce((sum, points) => sum + points, 0) / values.length)

  return { sanity: value, threshold: thresholdFromSanity(value) }
}
