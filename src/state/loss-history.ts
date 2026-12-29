import type { Mind, MindPhase, SanityEvent } from '../shared/types/sanity.types'
import { sanityReducer } from './sanity-rules'

export const MAX_LOSSES = 50

/** A loss that can be undone, with what is needed to tell how the mind would be without it. */
export interface SanityLoss {
  investigatorId: number
  /** ISO 8601 (UTC). The timeline has the loss at this same time. */
  at: string
  from: number
  to: number
  before: Mind
  /** What changed the same mind since then, other than losses, and the phase it found. */
  later: readonly { event: SanityEvent; found: MindPhase['name'] }[]
}

interface TrackedEvent {
  investigatorId: number
  before: Mind
  after: Mind
  event: SanityEvent
  at: string
}

export function forgetLosses(losses: readonly SanityLoss[], investigatorId: number): readonly SanityLoss[] {
  return losses.filter((loss) => loss.investigatorId !== investigatorId)
}

/** The losses of the whole group, oldest first, after one more event. */
export function trackEvent(
  losses: readonly SanityLoss[],
  { investigatorId, before, after, event, at }: TrackedEvent
): readonly SanityLoss[] {
  if (after === before) return losses
  if (event.type === 'sanity_lost') {
    return [...losses, { investigatorId, at, from: before.sanity, to: after.sanity, before, later: [] }].slice(-MAX_LOSSES)
  }
  // The Keeper wrote the right value: an older loss has nothing to give back
  if (event.type === 'sanity_corrected') return forgetLosses(losses, investigatorId)
  const step = { event, found: before.phase.name }
  return losses.map((loss) => (loss.investigatorId === investigatorId ? { ...loss, later: [...loss.later, step] } : loss))
}

/** These answer a phase: without the phase that they answered, they never happened. */
const ANSWERS: SanityEvent['type'][] = ['int_check_passed', 'int_check_failed', 'bout_started', 'bout_ended', 'temporary_insanity_set', 'indefinite_insanity_set']

/**
 * The mind as if the loss had never happened. What came later and does not
 * depend on it, as a gain or the end of the day, stays. Only for the newest
 * loss of an investigator: the ones after it are not in `later`.
 */
export function mindWithoutLoss({ before, later }: SanityLoss): Mind {
  return later.reduce(
    (mind, { event, found }) => (ANSWERS.includes(event.type) && found !== mind.phase.name ? mind : sanityReducer(mind, event)),
    before
  )
}

/** The loss that would take the current bout of the investigator with it. Undefined when it is not in the history. */
export function boutCause(losses: readonly SanityLoss[], investigatorId: number): SanityLoss | undefined {
  return losses.filter((loss) => loss.investigatorId === investigatorId && mindWithoutLoss(loss).phase.name !== 'bout').at(-1)
}
