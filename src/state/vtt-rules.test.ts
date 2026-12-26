import { describe, expect, it } from 'vitest'
import { sanityReducer, createMind } from './sanity-rules'
import { followSheet, toSanityEvents, toSnapshot } from './vtt-rules'
import { NO_CHASE } from './chase-rules'
import type { Mind, SanityEvent } from '../shared/types/sanity.types'
import type { VttIncomingEvent } from '../shared/types/vtt.types'

const who = { externalId: 'a1' }
const random = () => 0.35
const after = (mind: Mind, ...events: SanityEvent[]) => events.reduce(sanityReducer, mind)
const take = (mind: Mind, event: VttIncomingEvent) => after(mind, ...toSanityEvents(event, mind, random))
const bout = { type: 'sanity.bout', ...who, kind: 'faint', rounds: 2 } as const

const sane = createMind(60)
const waiting = after(sane, { type: 'sanity_lost', amount: 5 })
const due = after(waiting, { type: 'int_check_passed', hours: 3 })
const inBout = after(due, { type: 'bout_started', kind: 'mania', rounds: 9 })
const latent = after(inBout, { type: 'bout_ended' })
const indefinite = after(sane, { type: 'sanity_lost', amount: 12 })
const permanent = after(createMind(3), { type: 'sanity_lost', amount: 3 })

describe('a bout from the tabletop', () => {
  it.each([['sane', sane], ['int_check', waiting], ['bout_due', due], ['bout', inBout], ['latent', latent], ['indefinite', indefinite]])(
    'starts from %s, and leaves the Sanity as it was', (_name, mind) => {
      const next = take(mind, bout)
      expect(next.phase).toMatchObject({ name: 'bout', bout: { kind: 'faint', rounds: 2 } })
      expect({ ...next, phase: null }).toEqual({ ...mind, phase: null })
    })

  it('brings the insanity that was missing, and keeps the one that was there', () => {
    expect(toSanityEvents(bout, waiting, random)).toEqual([{ type: 'int_check_passed', hours: 4 }, { type: 'bout_started', kind: 'faint', rounds: 2 }])
    expect(take(sane, bout).phase).toMatchObject({ insanity: { type: 'temporary', hours: 4 } })
    expect(take(latent, bout).phase).toMatchObject({ insanity: { type: 'temporary', hours: 3 } })
    expect(take(indefinite, bout).phase).toMatchObject({ insanity: { type: 'indefinite' } })
  })

  it('rolls what did not come, and changes nothing in who lost all the Sanity', () => {
    expect(take(sane, { type: 'sanity.bout', ...who }).phase).toMatchObject({ bout: { kind: 'paranoia', rounds: 4 } })
    expect(take(permanent, bout)).toEqual(permanent)
  })
})

it('ends what the sheet no longer has, from wherever the mind is', () => {
  const end = { type: 'sanity.temporary_end', ...who } as const
  for (const mind of [sane, waiting, due, inBout, latent]) expect(take(mind, end).phase).toEqual({ name: 'sane' })
  expect(take(take(indefinite, bout), end).phase).toEqual({ name: 'latent', insanity: { type: 'indefinite' } })
  expect(take(indefinite, { type: 'sanity.indefinite_end', ...who })).toMatchObject({ sanity: 48, dayStart: 48, dayLoss: 0, phase: { name: 'sane' } })
  expect(take(latent, { type: 'sanity.indefinite_end', ...who })).toEqual(latent)
  expect(take(waiting, { type: 'sanity.day_end', ...who })).toMatchObject({ dayStart: 55, dayLoss: 0 })
})

it('takes the Mythos with the maximum, and nothing from what is not about the mind', () => {
  expect(take(sane, { type: 'sanity.mythos', ...who, mythos: 50 })).toMatchObject({ mythos: 50, sanity: 49, dayLoss: 0 })
  for (const event of [{ type: 'audio.stop_all' }, { type: 'session.pause', paused: true }, { type: 'investigator.status', ...who, isDead: true }] as const) {
    expect(toSanityEvents(event, sane)).toEqual([])
  }
})

it('follows the sheet of who was not imported yet', () => {
  const member = { externalId: 'a1', characterName: 'Lia', sanity: 60 }
  expect(followSheet(member, { type: 'sanity.loss', ...who, points: 99 })).toEqual({ ...member, sanity: 0 })
  expect(followSheet(member, { type: 'sanity.mythos', ...who, mythos: 45 })).toEqual({ ...member, sanity: 54, mythos: 45 })
  expect(followSheet(member, { type: 'investigator.status', ...who, isDead: true })).toEqual({ ...member, isDead: true })
  expect(followSheet(member, { type: 'sanity.day_end', ...who })).toBe(member)
})

it('tells the scenes without their notes or steps', () => {
  const scene = { id: 4, investigation_id: 1, name: 'O Porão', notes: 'secret', show_in_live: 1 as const, position: 0, kind: 'sequential' as const, steps: [] }
  const snapshot = toSnapshot({ investigators: [], groupSanity: null, groupThreshold: 'normal' }, { level: 1, isVacuum: false, isPushing: false, lastPush: null }, NO_CHASE, [scene])
  expect(snapshot.scenes).toEqual([{ id: 4, name: 'O Porão', kind: 'sequential' }])
})
