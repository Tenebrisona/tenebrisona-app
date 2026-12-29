import type { Investigator } from '../shared/types/investigation.types'
import type { VttIncomingEvent, VttPartyMember, VttStage, VttStateSnapshot, VttTarget } from '../shared/types/vtt.types'
import type { Mind, SanityEvent } from '../shared/types/sanity.types'
import { boutFromRoll, rollD10 } from './bout-table'
import type { ChaseState } from './chase-rules'
import type { GroupSanity } from './group-sanity'
import type { Tension } from './mythos-rules'
import { createMind, hasSonicScar, maxSanity, sanityReducer } from './sanity-rules'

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

/** Whom the Keeper can import without choosing anything: nobody here has this name, and the sheet has a Sanity. */
export const importableOf = (party: readonly VttPartyMember[], investigators: readonly Investigator[]): VttPartyMember[] =>
  strangersOf(party, investigators).filter(({ characterName, sanity }, index, strangers) =>
    sanity !== undefined && ![...investigators.map((i) => i.character_name), ...strangers.slice(0, index).map((other) => other.characterName)]
      .some((name) => plainName(name) === plainName(characterName)))

type SheetMind = Pick<VttPartyMember, 'dayLoss' | 'isTemporary' | 'isIndefinite'>

/**
 * What the sheet says of the day and of the insanities, for a mind that may not know it yet. What the sheet does not
 * have ends nothing here: the Keeper may have it only in the app, and the system does not mark a bout told in summary.
 * CoC7 marks the temporary one in any loss of 5 or more, before the INT roll: while the roll or its bout is waiting, it
 * says nothing.
 */
export function alignEvents(
  { dayLoss, isTemporary, isIndefinite }: SheetMind, random: () => number = Math.random, phase: Mind['phase']['name'] = 'sane'
): SanityEvent[] {
  const isWaiting = phase === 'int_check' || phase === 'bout_due'
  return [
    ...(dayLoss === undefined ? [] : [{ type: 'day_loss_set', dayLoss } as const]),
    ...(isIndefinite ? [{ type: 'indefinite_insanity_set' } as const] : isTemporary && !isWaiting ? [{ type: 'temporary_insanity_set', hours: rollD10(random) } as const] : [])
  ]
}

/** The mind of who is imported, as the sheet has it. */
export const mindOfMember = (member: VttPartyMember, random?: () => number): Mind =>
  alignEvents(member, random).reduce(sanityReducer, createMind(member.sanity ?? 0, member.mythos))

/** The bout, from wherever the mind is: the tabletop already decided it, so the steps before it are taken here. */
function toBout(event: Extract<VttIncomingEvent, { type: 'sanity.bout' }>, { phase }: Mind, random: () => number): SanityEvent[] {
  const hours = phase.name === 'int_check' || phase.name === 'sane' ? rollD10(random) : 0
  const bout = { kind: event.kind ?? boutFromRoll(rollD10(random)), rounds: event.rounds ?? rollD10(random) }
  switch (phase.name) {
    case 'sane':
      return [{ type: 'bout_forced', ...bout, hours }]
    case 'int_check':
      return [{ type: 'int_check_passed', hours }, { type: 'bout_started', ...bout }]
    case 'bout':
      return [{ type: 'bout_ended' }, { type: 'bout_started', ...bout }]
    default:
      return [{ type: 'bout_started', ...bout }]
  }
}

/**
 * What the event is for the rules of the game, for who has this mind now. The dice that it did not bring are
 * rolled here. Empty when it is not about the mind.
 */
export function toSanityEvents(event: VttIncomingEvent, mind: Mind, random: () => number = Math.random): SanityEvent[] {
  switch (event.type) {
    case 'sanity.loss':
      return [{ type: 'sanity_lost', amount: event.points }]
    case 'sanity.gain':
      return [{ type: 'sanity_gained', amount: event.points }]
    case 'sanity.mythos':
      return [{ type: 'mythos_changed', mythos: event.mythos }]
    case 'sanity.int_check':
      return [event.passed ? { type: 'int_check_passed', hours: rollD10(random) } : { type: 'int_check_failed' }]
    case 'sanity.bout':
      return toBout(event, mind, random)
    case 'sanity.bout_end':
      return [{ type: 'bout_ended' }]
    case 'sanity.temporary_end':
      // An indefinite insanity goes on without its bout, and who still had to roll INT has nothing left to roll
      return [{ type: 'int_check_failed' }, { type: 'bout_ended' }, { type: 'temporary_insanity_ended' }]
    case 'sanity.temporary_start':
      // Any loss of 5 or more marks it too: there, the INT roll and the card decide
      return mind.phase.name !== 'sane' ? [] : toBout({ ...event, type: 'sanity.bout' }, mind, random)
    case 'sanity.indefinite_start':
      return [{ type: 'indefinite_insanity_set' }]
    case 'investigator.sync':
      return [
        ...(event.mythos === undefined ? [] : [{ type: 'mythos_changed', mythos: event.mythos } as const]),
        // The same Sanity is no correction, and keeps what can be undone
        ...(event.sanity === undefined || event.sanity === mind.sanity ? [] : [{ type: 'sanity_corrected', sanity: event.sanity } as const]),
        ...alignEvents(event, random, mind.phase.name)
      ]
    case 'sanity.indefinite_end':
      return [{ type: 'indefinite_insanity_cured' }]
    case 'sanity.day_end':
      return [{ type: 'day_ended' }]
    default:
      return []
  }
}

/** Who was not imported yet follows the sheet: only what the event says of it changes. */
export function followSheet(member: VttPartyMember, event: VttIncomingEvent): VttPartyMember {
  switch (event.type) {
    case 'sanity.loss':
    case 'sanity.gain': {
      if (member.sanity === undefined) return member
      const change = event.type === 'sanity.loss' ? -event.points : event.points
      return { ...member, sanity: Math.min(maxSanity(0), Math.max(0, member.sanity + change)) }
    }
    case 'sanity.mythos':
      return {
        ...member, mythos: event.mythos, ...(member.sanity !== undefined && { sanity: Math.min(member.sanity, maxSanity(event.mythos)) })
      }
    case 'investigator.status':
      return { ...member, isDead: event.isDead }
    case 'sanity.temporary_start':
    case 'sanity.temporary_end':
      return { ...member, isTemporary: event.type === 'sanity.temporary_start' }
    case 'sanity.indefinite_start':
    case 'sanity.indefinite_end':
      return { ...member, isIndefinite: event.type === 'sanity.indefinite_start' }
    case 'investigator.sync': {
      const { sanity, mythos, dayLoss, isTemporary, isIndefinite } = event
      const sheet = Object.entries({ sanity, mythos, dayLoss, isTemporary, isIndefinite }).filter(([, value]) => value !== undefined)
      return { ...member, ...Object.fromEntries(sheet) }
    }
    default:
      return member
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
  { isActive, role, style, distance, round }: ChaseState,
  stage: VttStage,
  hasListener: (investigatorId: number) => boolean
): VttStateSnapshot {
  return {
    ...stage,
    investigators: investigators.map(({ id, external_id, character_name, sanity, status, mind }) => ({
      id,
      externalId: external_id,
      characterName: character_name,
      sanity,
      maxSanity: maxSanity(mind.mythos),
      mythos: mind.mythos,
      dayStart: mind.dayStart,
      dayLoss: mind.dayLoss,
      isDead: status === 'dead',
      phase: mind.phase.name,
      insanity: 'insanity' in mind.phase ? mind.phase.insanity.type : null,
      hasScar: hasSonicScar(mind),
      bout: mind.phase.name === 'bout' ? mind.phase.bout : null,
      hasWhisperListener: hasListener(id)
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
