import type { SanityLoss } from './loss-history'
import { isTraumaticLoss } from './sanity-rules'
import type { ShockKind } from '../shared/psychological'

/** What the table hears of one loss of Sanity. */
export interface Shock {
  kind: ShockKind
  /** Points really lost. */
  amount: number
}

export function shockOf({ before, from, to }: SanityLoss): Shock {
  const amount = from - to
  return { kind: isTraumaticLoss(before, amount) ? 'loss_major' : 'loss_minor', amount }
}

/**
 * The shock of a loss that was not in the history yet. Null when it only changed
 * in another way: a loss undone, a correction by hand, or an event after the loss.
 * One of who is away makes no sound either.
 */
export function newShock(previous: readonly SanityLoss[], losses: readonly SanityLoss[], away: ReadonlySet<number> = new Set()): Shock | null {
  const newest = losses.at(-1)
  // Later events copy the loss, but keep the mind from before it, which no other loss in the history has
  if (!newest || previous.some(({ before }) => before === newest.before)) return null
  return away.has(newest.investigatorId) ? null : shockOf(newest)
}
