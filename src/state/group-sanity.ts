import { hasSonicScar, needsDecision } from './sanity-rules'
import type { SanityThreshold } from '../shared/types/audio.types'
import type { Vital } from '../shared/types/vital.types'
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

interface Member {
  status: string
  mind: Mind
  /** 0 when the player is away today. */
  in_session?: 0 | 1
}

/** Alive, and with the player at the table. Whoever is away changes nothing in the sound of the night. */
export function countsTonight({ status, in_session }: Omit<Member, 'mind'>): boolean {
  return status !== 'dead' && in_session !== 0
}

/** The ones that Ao Vivo shows. */
export function presentOnes<T extends { in_session?: 0 | 1 }>(group: readonly T[]): T[] {
  return group.filter(({ in_session }) => in_session !== 0)
}

/** Ids of who is not at the table. */
export function awayIds(group: readonly { id: number; in_session?: 0 | 1 }[]): ReadonlySet<number> {
  return new Set(group.filter(({ in_session }) => in_session === 0).map(({ id }) => id))
}

/** The dead and the permanently insane are no longer player characters, and nobody plays for who is away. */
export function isInPlay(member: Member): boolean {
  return countsTonight(member) && member.mind.phase.name !== 'permanent'
}

/** Ids of who has the lowest Sanity. Empty when everyone is equal, or alone. */
export function worstOff(group: ({ id: number } & Member)[]): number[] {
  const inPlay = group.filter(isInPlay)
  const lowest = Math.min(...inPlay.map(({ mind }) => mind.sanity))
  const worst = inPlay.filter(({ mind }) => mind.sanity === lowest)
  return worst.length < inPlay.length ? worst.map(({ id }) => id) : []
}

/** `minds` are the ones that count tonight. */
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
  /** The dead, and who is away, whose mind is still in a bout, in case the Keeper brings them back. */
  silentBouts: ReadonlySet<number>
}

/** Who is in a bout of madness now, by id. */
export function activeBouts(group: ({ id: number } & Member)[]): Map<number, Bout> {
  return new Map(group.flatMap((member) => {
    const { phase } = member.mind
    return countsTonight(member) && phase.name === 'bout' ? [[member.id, phase.bout] as const] : []
  }))
}

/** The dead, and who is away, whose mind is still in a bout. */
export function silentBouts(group: ({ id: number } & Member)[]): Set<number> {
  return new Set(group.filter((member) => !countsTonight(member) && member.mind.phase.name === 'bout').map(({ id }) => id))
}

/** The rounds that each one who is dying at the table held, by id. */
export function dyingOnes(group: readonly ({ id: number; status: string; in_session?: 0 | 1 } & Vital)[]): Map<number, number> {
  return new Map(group.filter((member) => countsTonight(member) && member.vital === 'dying').map(({ id, held_rounds }) => [id, held_rounds]))
}

/** The bouts that begin with a change. Coming back from the dead goes on with the same one. */
export function startedBouts(before: GroupBouts, now: GroupBouts): Map<number, Bout> {
  return new Map([...now.bouts].filter(([id]) => !before.bouts.has(id) && !before.silentBouts.has(id)))
}

/** The living who wait for the Keeper to decide the INT roll or to start the bout, by id. */
export function undecidedMinds(group: ({ id: number } & Member)[]): Set<number> {
  return new Set(group.filter((member) => countsTonight(member) && needsDecision(member.mind)).map(({ id }) => id))
}

/** The scar of one living investigator is heard by the whole table. */
export function hasGroupScar(group: Member[]): boolean {
  return group.some((member) => countsTonight(member) && hasSonicScar(member.mind))
}
