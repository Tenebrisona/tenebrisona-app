import { describe, expect, it } from 'vitest'
import { forgetLosses, trackEvent } from './loss-history'
import type { SanityLoss } from './loss-history'
import { createMind, sanityReducer } from './sanity-rules'
import { newShock, shockOf } from './shock-rules'
import type { Mind, SanityEvent } from '../shared/types/sanity.types'

const lose = (amount: number): SanityEvent => ({ type: 'sanity_lost', amount })

function play(start: Mind, ...events: SanityEvent[]) {
  let mind = start
  const steps: (readonly SanityLoss[])[] = [[]]
  for (const event of events) {
    const after = sanityReducer(mind, event)
    steps.push(trackEvent(steps.at(-1)!, { investigatorId: 1, before: mind, after, event, at: 'the same instant' }))
    mind = after
  }
  return steps
}
const lastShock = (start: Mind, ...events: SanityEvent[]) => shockOf(play(start, ...events).at(-1)!.at(-1)!)

describe('the shock of a loss', () => {
  it.each([[1, 'loss_minor'], [4, 'loss_minor'], [5, 'loss_major'], [20, 'loss_major']])('of %i points at once is %s', (amount, kind) => {
    expect(lastShock(createMind(80), lose(amount))).toEqual({ kind, amount })
  })

  it('is traumatic for the loss that completes a fifth of the day, and only for that one', () => {
    // A fifth of 40 is 8
    expect(lastShock(createMind(40), lose(4), lose(3)).kind).toBe('loss_minor')
    expect(lastShock(createMind(40), lose(4), lose(4)).kind).toBe('loss_major')
    const bout: SanityEvent[] = [{ type: 'bout_started', kind: 'faint', rounds: 1 }, { type: 'bout_ended' }]
    expect(lastShock(createMind(40), lose(4), lose(4), ...bout, lose(1)).kind).toBe('loss_minor')
    expect(lastShock(createMind(40), lose(4), { type: 'day_ended' }, lose(4)).kind).toBe('loss_minor')
  })

  it('is traumatic when it takes the last point, and counts only what there was to lose', () => {
    const almostGone = { ...createMind(40), sanity: 2 }
    expect(lastShock(almostGone, lose(1)).kind).toBe('loss_minor')
    expect(lastShock(almostGone, lose(2))).toEqual({ kind: 'loss_major', amount: 2 })
    expect(lastShock(almostGone, lose(9))).toEqual({ kind: 'loss_major', amount: 2 })
  })
})

describe('a new shock', () => {
  it('comes from each new loss, even two in the same instant', () => {
    const steps = play(createMind(80), lose(1), lose(2))
    expect(newShock(steps[0], steps[1])?.amount).toBe(1)
    expect(newShock(steps[1], steps[2])?.amount).toBe(2)
    expect(newShock([], [])).toBeNull()
  })

  it('does not come from who is away', () => {
    const [none, one] = play(createMind(80), lose(1))
    const { investigatorId } = one[0]
    expect(newShock(none, one, new Set([investigatorId]))).toBeNull()
    expect(newShock(none, one, new Set([investigatorId + 1]))?.amount).toBe(1)
  })

  it('does not come from what happens after the loss, from an undo or from a correction', () => {
    const [, one, two, gained] = play(createMind(80), lose(1), lose(2), { type: 'sanity_gained', amount: 1 })
    expect(newShock(two, gained)).toBeNull()
    expect(newShock(two, one)).toBeNull()
    expect(newShock(two, forgetLosses(two, 1))).toBeNull()
  })
})
