import type { Investigator } from '../shared/types/investigation.types'
import type { VttIncomingEvent, VttPartyMember, VttStateSnapshot, VttTarget } from '../shared/types/vtt.types'
import type { SanityEvent } from '../shared/types/sanity.types'
import { boutFromRoll, rollD10 } from './bout-table'
import type { ChaseState } from './chase-rules'
import type { GroupSanity } from './group-sanity'
import type { Tension } from './mythos-rules'
import { maxSanity } from './sanity-rules'

/** The way two names are compared: without accents, case or repeated spaces. */
export const plainName = (name: string): string =>
  name.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase().replace(/\s+/g, ' ').trim()

/** By the actor and, for who has no actor yet, by the name, if only one has it. */
export function findTarget(investigators: readonly Investigator[], { externalId, characterName }: VttTarget): Investigator | undefined {
  const paired = externalId === undefined ? undefined : investigators.find((i) => i.external_id === externalId)
  if (paired || characterName === undefined) return paired
  const name = plainName(characterName)
  const namesakes = investigators.filter((i) =>
    plainName(i.character_name) === name && (externalId === undefined || i.external_id === null))
  return namesakes.length === 1 ? namesakes[0] : undefined
}

/** Who of the tabletop is not in the investigation yet. */
export const strangersOf = (party: readonly VttPartyMember[], investigators: readonly Investigator[]): VttPartyMember[] =>
  party.filter((member) => findTarget(investigators, member) === undefined)

/** What the event is for the rules of the game. The dice that it did not bring are rolled here. */
export function toSanityEvent(event: VttIncomingEvent, random: () => number = Math.random): SanityEvent | null {
  switch (event.type) {
    case 'sanity.loss':
      return { type: 'sanity_lost', amount: event.points }
    case 'sanity.gain':
      return { type: 'sanity_gained', amount: event.points }
    case 'sanity.int_check':
      return event.passed ? { type: 'int_check_passed', hours: rollD10(random) } : { type: 'int_check_failed' }
    case 'sanity.bout':
      return { type: 'bout_started', kind: event.kind ?? boutFromRoll(rollD10(random)), rounds: event.rounds ?? rollD10(random) }
    case 'sanity.bout_end':
      return { type: 'bout_ended' }
    default:
      return null
  }
}

interface Group {
  investigators: readonly Investigator[]
  groupSanity: number | null
  groupThreshold: GroupSanity['threshold']
}

export function toSnapshot(
  { investigators, groupSanity, groupThreshold }: Group,
  { level, isVacuum, isPushing }: Tension,
  { isActive, role, style, distance, round }: ChaseState
): VttStateSnapshot {
  return {
    investigators: investigators.map(({ id, external_id, character_name, sanity, status, mind }) => ({
      id, externalId: external_id, characterName: character_name, sanity, maxSanity: maxSanity(mind.mythos), isDead: status === 'dead', phase: mind.phase.name
    })),
    // An average may have a fraction, and the tabletop only shows it
    groupSanity: groupSanity === null ? null : Math.round(groupSanity),
    groupThreshold,
    mythosLevel: level,
    isVacuum,
    isPushing,
    chase: { isActive, role, style, distance, round }
  }
}
