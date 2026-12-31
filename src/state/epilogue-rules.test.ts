import { describe, expect, it } from 'vitest'
import { DEFAULT_OPTIONS, canPractice, closingEvents, outcomeOf, rollMissing, rollsFor } from './epilogue-rules'
import type { Dice, PracticeOptions } from './epilogue-rules'
import { createMind, sanityReducer } from './sanity-rules'
import { PRACTICES } from '../shared/types/epilogue.types'
import type { Practice } from '../shared/types/epilogue.types'
import type { Mind } from '../shared/types/sanity.types'

const sane = createMind(50)
const ill: Mind = { ...sane, dayStart: 70, dayLoss: 20, phase: { name: 'latent', insanity: { type: 'indefinite' } } }
const result = (practice: Practice, mind: Mind, dice: Dice, options: Partial<PracticeOptions> = {}) =>
  outcomeOf(practice, mind, { ...DEFAULT_OPTIONS, ...options }, dice)
const uses = (practice: Practice, mind: Mind, dice: Dice, options: Partial<PracticeOptions> = {}) =>
  rollsFor(practice, mind, { ...DEFAULT_OPTIONS, ...options }, dice).map(({ use }) => use)

describe('who can do what', () => {
  it('keeps the treatments for the indefinite insanity, and nothing for the permanent one', () => {
    expect(PRACTICES.filter((practice) => canPractice(practice, sane))).toEqual(['reward', 'mastery', 'psychotherapy', 'self_help'])
    expect(PRACTICES.filter((practice) => canPractice(practice, ill))).toEqual([...PRACTICES])
    expect(PRACTICES.filter((practice) => canPractice(practice, createMind(0)))).toEqual([])
  })

  it('has nothing to give to who is at the maximum', () => {
    expect(canPractice('reward', createMind(79, 20))).toBe(false)
  })
})

describe('gains', () => {
  it('gives the dice of the Keeper with the bonus, never over the maximum', () => {
    const reward = { count: 2, sides: 4, bonus: 1 }
    expect(result('reward', sane, { reward: 5 }, { reward })).toMatchObject({ from: 50, to: 56, isCured: false })
    expect(result('reward', createMind(78, 20), { reward: 8 }, { reward })?.to).toBe(79)
    expect(result('reward', sane, { reward: 9 }, { reward })).toBeNull()
    expect(result('reward', sane, { reward: 1 }, { reward })).toBeNull()
    expect(result('mastery', sane, { mastery: 12 })?.to).toBe(62)
  })
})

describe('private care', () => {
  it('asks for the next roll as the dice fall', () => {
    expect(uses('private_care', ill, {})).toEqual(['treatment'])
    expect(uses('private_care', ill, { treatment: 95 })).toEqual(['treatment', 'gain'])
    expect(uses('private_care', ill, { treatment: 95, gain: 2 })).toEqual(['treatment', 'gain', 'sanity'])
    expect(uses('private_care', ill, { treatment: 96 })).toEqual(['treatment', 'loss'])
  })

  it('rolls Sanity with the points already given', () => {
    expect(result('private_care', ill, { treatment: 10, gain: 3, sanity: 53 })).toMatchObject({ to: 53, isCured: true })
    expect(result('private_care', ill, { treatment: 10, gain: 3, sanity: 54 })).toMatchObject({ to: 53, isCured: false })
  })

  it('ends the insanity and starts the count of the day again', () => {
    const after = result('private_care', ill, { treatment: 10, gain: 1, sanity: 1 })!.events.reduce(sanityReducer, ill)
    expect(after).toMatchObject({ sanity: 51, dayStart: 51, dayLoss: 0, phase: { name: 'sane' } })
  })

  it('takes points in a bad month, without a bout', () => {
    const outcome = result('private_care', ill, { treatment: 96, loss: 6 })!
    expect(outcome).toMatchObject({ to: 44, isSetback: true, isCured: false })
    expect(outcome.events.reduce(sanityReducer, ill).phase).toEqual(ill.phase)
  })
})

it('gives the institution the odds of the Keeper', () => {
  expect(uses('institution', ill, { treatment: 51 })).toEqual(['treatment'])
  expect(result('institution', ill, { treatment: 51 })).toMatchObject({ events: [], to: 50, isSetback: false })
  expect(uses('institution', ill, { treatment: 51 }, { institutionOdds: 60 })).toEqual(['treatment', 'gain'])
  expect(result('institution', ill, { treatment: 100, loss: 1 }, { institutionOdds: 95 })).toMatchObject({ to: 49, isSetback: true })
})

it('rolls Psychoanalysis, with the fumble of who has less than 50', () => {
  expect(result('psychotherapy', sane, { analyst: 50, gain: 2 })?.to).toBe(52)
  expect(result('psychotherapy', sane, { analyst: 99 })?.to).toBe(50)
  expect(uses('psychotherapy', sane, { analyst: 96 }, { analystSkill: 49 })).toEqual(['analyst', 'loss'])
  expect(result('psychotherapy', sane, { analyst: 100, loss: 4 })?.to).toBe(46)
  // It helps, and only the treatments cure
  expect(result('psychotherapy', ill, { analyst: 1, gain: 3 })?.isCured).toBe(false)
})

describe('self-help', () => {
  it('gives 1D6 or takes 1', () => {
    expect(result('self_help', sane, { sanity: 50, gain: 6 })).toMatchObject({ to: 56, hasLostConnection: false })
    expect(result('self_help', sane, { sanity: 51 })).toMatchObject({ to: 49, hasLostConnection: false })
    expect(result('self_help', ill, { sanity: 5, gain: 1 })?.isCured).toBe(false)
  })

  it('cures with the key connection, or loses it', () => {
    const options = { hasConnection: true }
    expect(result('self_help', ill, { sanity: 50, gain: 1 }, options)).toMatchObject({ to: 51, isCured: true })
    expect(result('self_help', ill, { sanity: 51 }, options)).toMatchObject({ to: 49, isCured: false, hasLostConnection: true })
  })

  it('can take the last point', () => {
    const last = createMind(1)
    expect(result('self_help', last, { sanity: 2 })!.events.reduce(sanityReducer, last).phase.name).toBe('permanent')
  })
})

it('lets the Keeper end the insanity without a roll', () => {
  expect(result('let_go', ill, {})).toMatchObject({ from: 50, to: 50, isCured: true })
  expect(result('let_go', sane, {})).toBeNull()
})

describe('the dice of the app', () => {
  it('rolls only what is missing', () => {
    expect(rollMissing('private_care', ill, DEFAULT_OPTIONS, { treatment: 20, sanity: 7 }, () => 0.99)).toEqual({ treatment: 20, gain: 3, sanity: 7 })
  })

  it('always gives a result that counts', () => {
    for (const practice of PRACTICES) {
      for (let i = 0; i < 200; i++) {
        const options = { ...DEFAULT_OPTIONS, reward: { count: 3, sides: 8, bonus: 2 }, hasConnection: i % 2 === 0 }
        expect(outcomeOf(practice, ill, options, rollMissing(practice, ill, options, {}))).not.toBeNull()
      }
    }
  })

  it('reads 00 and 0 as 100, and keeps the lower tens with a bonus die', () => {
    expect(rollMissing('private_care', ill, DEFAULT_OPTIONS, {}, () => 0).treatment).toBe(100)
    const numbers = [0.5, 0.9, 0.2, 0]
    const options = { ...DEFAULT_OPTIONS, hasConnection: true }
    expect(rollMissing('self_help', ill, options, {}, () => numbers.shift() ?? 0).sanity).toBe(25)
  })
})

it('closes the chapter with the mind at rest, and leaves the indefinite insanity', () => {
  const close = (mind: Mind) => closingEvents(mind).reduce(sanityReducer, mind)
  const bout = { kind: 'flee', rounds: 3 } as const
  const temporary = { type: 'temporary', hours: 4 } as const
  const indefinite = { type: 'indefinite' } as const
  expect(close({ ...ill, phase: { name: 'latent', insanity: temporary } })).toMatchObject({ dayStart: 50, dayLoss: 0, phase: { name: 'sane' } })
  expect(close({ ...ill, phase: { name: 'bout', insanity: temporary, bout } }).phase).toEqual({ name: 'sane' })
  expect(close({ ...ill, phase: { name: 'int_check' } }).phase).toEqual({ name: 'sane' })
  for (const phase of [{ name: 'bout_due', insanity: indefinite }, { name: 'bout', insanity: indefinite, bout }, ill.phase] as const) {
    expect(close({ ...ill, phase })).toMatchObject({ dayLoss: 0, phase: { name: 'latent', insanity: indefinite } })
  }
  expect(close(createMind(0))).toEqual(createMind(0))
})
