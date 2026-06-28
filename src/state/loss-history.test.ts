import { describe, expect, it } from 'vitest'
import type { Mind, SanityEvent } from '../shared/types/sanity.types'
import { boutCause, forgetLosses, MAX_LOSSES, mindWithoutLoss, trackEvent } from './loss-history'
import type { SanityLoss } from './loss-history'
import { createMind, sanityReducer } from './sanity-rules'

const lose = (amount: number): SanityEvent => ({ type: 'sanity_lost', amount })
const gain = (amount: number): SanityEvent => ({ type: 'sanity_gained', amount })
const PASSED: SanityEvent = { type: 'int_check_passed', hours: 4 }
const BOUT: SanityEvent = { type: 'bout_started', kind: 'paranoia', rounds: 3 }
const BOUT_ENDED: SanityEvent = { type: 'bout_ended' }
const DAY_ENDED: SanityEvent = { type: 'day_ended' }

/** One investigator, who goes through the events in order. */
function play(start: Mind, ...events: SanityEvent[]) {
  let mind = start
  let losses: readonly SanityLoss[] = []
  events.forEach((event, i) => {
    const next = sanityReducer(mind, event)
    losses = trackEvent(losses, { investigatorId: 1, before: mind, after: next, event, at: `t${i}` })
    mind = next
  })
  return { mind, losses }
}
/** The mind after the newest loss is undone. */
const undo = ({ losses }: ReturnType<typeof play>) => mindWithoutLoss(losses.at(-1)!)

describe('undoing a loss', () => {
  it('brings back the points, the day and the phase', () => {
    const start = createMind(80)
    expect(undo(play(start, lose(3)))).toEqual(start)
    expect(undo(play(start, lose(10)))).toEqual(start)
    expect(undo(play(start, lose(80)))).toEqual(start)
    expect(undo(play(start, lose(3), lose(13)))).toEqual({ ...start, sanity: 77, dayLoss: 3 })
  })

  it('takes away the bout that the loss opened, at any point of it', () => {
    const start = createMind(80)
    expect(undo(play(start, lose(5), PASSED))).toEqual(start)
    expect(undo(play(start, lose(5), { type: 'int_check_failed' }))).toEqual(start)
    expect(undo(play(start, lose(5), PASSED, BOUT))).toEqual(start)
    expect(undo(play(start, lose(5), PASSED, BOUT, BOUT_ENDED))).toEqual(start)
    // The Keeper started another one, but it needed the same insanity
    expect(undo(play(start, lose(5), PASSED, BOUT, BOUT_ENDED, BOUT))).toEqual(start)
    expect(undo(play(start, lose(16), BOUT))).toEqual(start)
  })

  it('keeps the insanity that was there before', () => {
    const insane = play(createMind(80), lose(5), PASSED, BOUT, BOUT_ENDED).mind
    expect(undo(play(insane, lose(1)))).toEqual(insane)
    expect(undo(play(insane, lose(1), BOUT))).toEqual(insane)
    expect(undo(play(insane, lose(30), BOUT, BOUT_ENDED))).toEqual(insane)
  })

  it('does not take an INT roll that belongs to an older loss', () => {
    const { mind, losses } = play(createMind(80), lose(5), lose(1), PASSED, BOUT)
    expect(mindWithoutLoss(losses[1])).toEqual({ ...mind, sanity: 75, dayLoss: 5 })
    expect(mindWithoutLoss(losses[0]).phase.name).toBe('sane')
  })

  it('keeps what was gained later, up to the maximum', () => {
    expect(undo(play(createMind(60), lose(10), gain(4)))).toEqual({ ...createMind(60), sanity: 64 })
    expect(undo(play(createMind(97), lose(5), gain(5))).sanity).toBe(99)
  })

  it('keeps the end of the day, which then starts from the restored points', () => {
    expect(undo(play(createMind(80), lose(2), lose(3), DAY_ENDED))).toEqual({ ...createMind(80), sanity: 78, dayStart: 78 })
  })

  it('keeps a cure of what was there before, and needs none for what the loss caused', () => {
    const cure: SanityEvent = { type: 'indefinite_insanity_cured' }
    const start = play(createMind(80), lose(2)).mind
    expect(undo(play(start, lose(20), BOUT, BOUT_ENDED, cure))).toEqual(start)

    const insane = play(createMind(80), lose(16), BOUT, BOUT_ENDED).mind
    expect(undo(play(insane, lose(1), BOUT, BOUT_ENDED, cure))).toEqual(createMind(64))
  })

  it('keeps a new Mythos skill, with its maximum', () => {
    expect(undo(play(createMind(90), lose(10), { type: 'mythos_changed', mythos: 15 })))
      .toMatchObject({ sanity: 84, mythos: 15, phase: { name: 'sane' } })
  })
})

describe('the history', () => {
  const corrected: SanityEvent = { type: 'sanity_corrected', sanity: 50 }

  it('goes back through several losses', () => {
    const { losses } = play(createMind(80), lose(3), gain(1), lose(4))
    expect(losses.map(({ from, to, at }) => [from, to, at])).toEqual([[80, 77, 't0'], [78, 74, 't2']])
    expect(mindWithoutLoss(losses[1]).sanity).toBe(78)
    expect(mindWithoutLoss(losses[0]).sanity).toBe(81)
  })

  it('starts over when the Keeper writes the Sanity by hand', () => {
    expect(play(createMind(80), lose(3), corrected).losses).toEqual([])
    expect(play(createMind(80), lose(3), corrected, lose(2)).losses).toHaveLength(1)
  })

  it('ignores what had no effect', () => {
    const { losses } = play(createMind(80), lose(5), PASSED, BOUT)
    expect(play(createMind(80), lose(5), PASSED, BOUT, lose(4), DAY_ENDED, gain(-1)).losses).toHaveLength(losses.length)
  })

  it('separates the investigators', () => {
    const before = createMind(80)
    const track = (losses: readonly SanityLoss[], investigatorId: number, event: SanityEvent) =>
      trackEvent(losses, { investigatorId, before, after: sanityReducer(before, event), event, at: 't' })
    const both = track(track([], 1, lose(3)), 2, lose(4))
    expect(track(both, 2, corrected).map(({ investigatorId }) => investigatorId)).toEqual([1])
    expect(track(both, 1, gain(2)).map(({ later }) => later.length)).toEqual([1, 0])
    expect(forgetLosses(both, 1).map(({ investigatorId }) => investigatorId)).toEqual([2])
  })

  it('forgets the oldest losses', () => {
    const { losses } = play(createMind(99), ...Array.from({ length: MAX_LOSSES + 5 }, () => [lose(1), DAY_ENDED]).flat())
    expect(losses).toHaveLength(MAX_LOSSES)
    expect(losses[0].from).toBe(94)
  })
})

describe('the cause of a bout', () => {
  const cause = (...events: SanityEvent[]) => boutCause(play(createMind(80), ...events).losses, 1)?.at

  it('is the loss that takes the bout with it', () => {
    expect(cause(lose(5), PASSED, BOUT)).toBe('t0')
    expect(cause(lose(5), lose(1), PASSED, BOUT)).toBe('t0')
    expect(cause(lose(5), PASSED, BOUT, BOUT_ENDED, lose(1), BOUT)).toBe('t4')
    expect(cause(lose(5), PASSED, BOUT, BOUT_ENDED, BOUT)).toBe('t0')
  })

  it('is unknown when the insanity is older than the history', () => {
    const insane = play(createMind(80), lose(5), PASSED, BOUT, BOUT_ENDED).mind
    expect(boutCause(play(insane, BOUT).losses, 1)).toBeUndefined()
  })
})
