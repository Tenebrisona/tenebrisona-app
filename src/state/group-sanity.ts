import { hasSonicScar, needsDecision } from './sanity-rules'
import type { SanityThreshold } from '../shared/types/audio.types'
import type { Bout, GroupSanityMode, Mind } from '../shared/types/sanity.types'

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

/** The dead and the permanently insane are no longer player characters. */
export function isInPlay({ status, mind }: { status: string; mind: Mind }): boolean {
  return status !== 'dead' && mind.phase.name !== 'permanent'
}

/** Ids of who has the lowest Sanity. Empty when everyone is equal, or alone. */
export function worstOff(group: { id: number; status: string; mind: Mind }[]): number[] {
  const inPlay = group.filter(isInPlay)
  const lowest = Math.min(...inPlay.map(({ mind }) => mind.sanity))
  const worst = inPlay.filter(({ mind }) => mind.sanity === lowest)
  return worst.length < inPlay.length ? worst.map(({ id }) => id) : []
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

export interface GroupBouts {
  /** Who is in a bout of madness now, by id. */
  bouts: ReadonlyMap<number, Bout>
  /** The dead whose mind is still in a bout, in case the Keeper brings them back. */
  silentBouts: ReadonlySet<number>
}

/** Who is in a bout of madness now, by id. */
export function activeBouts(group: { id: number; status: string; mind: Mind }[]): Map<number, Bout> {
  return new Map(group.flatMap(({ id, status, mind: { phase } }) =>
    status !== 'dead' && phase.name === 'bout' ? [[id, phase.bout] as const] : []
  ))
}

/** The dead whose mind is still in a bout. */
export function silentBouts(group: { id: number; status: string; mind: Mind }[]): Set<number> {
  return new Set(group.filter(({ status, mind }) => status === 'dead' && mind.phase.name === 'bout').map(({ id }) => id))
}

/** The bouts that begin with a change. Coming back from the dead goes on with the same one. */
export function startedBouts(before: GroupBouts, now: GroupBouts): Map<number, Bout> {
  return new Map([...now.bouts].filter(([id]) => !before.bouts.has(id) && !before.silentBouts.has(id)))
}

/** The living who wait for the Keeper to decide the INT roll or to start the bout, by id. */
export function undecidedMinds(group: { id: number; status: string; mind: Mind }[]): Set<number> {
  return new Set(group.filter(({ status, mind }) => status !== 'dead' && needsDecision(mind)).map(({ id }) => id))
}

/** The scar of one living investigator is heard by the whole table. */
export function hasGroupScar(group: { status: string; mind: Mind }[]): boolean {
  return group.some(({ status, mind }) => status !== 'dead' && hasSonicScar(mind))
}
