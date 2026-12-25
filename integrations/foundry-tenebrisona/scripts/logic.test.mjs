import { describe, expect, it } from 'vitest'
import {
  createCombatTracker, createSanityTracker, isInvestigator, isSpeaker, partyOf, pushedRollOf, readSanity, resolveTarget
} from './logic.mjs'

const actorWith = (san, extra = {}) => ({
  uuid: 'Actor.abc', name: 'Harvey', type: 'character', isToken: false, hasPlayerOwner: true, system: { attribs: { san: { value: san } } }, ...extra
})
const changeTo = (value) => ({ system: { attribs: { san: { value } } } })

describe('sanity', () => {
  it('is read from the sheet, or is missing', () => {
    expect(readSanity(actorWith(55))).toBe(55)
    expect(readSanity(actorWith('55'))).toBe(55)
    for (const actor of [actorWith(null), actorWith('?'), {}, null]) expect(readSanity(actor)).toBeNull()
  })

  it('becomes one loss or gain, against what was seen last', () => {
    const tracker = createSanityTracker()
    const actor = actorWith(60)
    tracker.seed([actor])
    const update = (value, changed = changeTo(value)) => {
      actor.system.attribs.san.value = value
      return tracker.observe(actor, changed)
    }
    const target = { externalId: 'Actor.abc', characterName: 'Harvey' }
    expect(update(55)).toEqual({ type: 'sanity.loss', ...target, points: 5 })
    expect(update(55)).toBeNull()
    expect(update(57, { 'system.attribs.san.value': 57 })).toEqual({ type: 'sanity.gain', ...target, points: 2 })
    // The maximum fell and took the points with it
    expect(update(50, { name: 'x' })).toBeNull()
    expect(update(49)).toMatchObject({ points: 1 })
  })

  it('says nothing about who had none, nor about who is not of a player', () => {
    const tracker = createSanityTracker()
    tracker.seed([actorWith(null)])
    expect(tracker.observe(actorWith(60), changeTo(60))).toBeNull()
    for (const extra of [{ type: 'npc' }, { hasPlayerOwner: false }, { isToken: true }]) {
      expect(isInvestigator(actorWith(60, extra))).toBe(false)
      expect(tracker.observe(actorWith(10, extra), changeTo(10))).toBeNull()
    }
  })
})

it('tells the party, and who an event is about', () => {
  expect(partyOf([actorWith(1), actorWith(1, { uuid: 'Actor.b', name: ' ' }), actorWith(1, { type: 'npc' })]))
    .toEqual({ type: 'party.sync', members: [{ externalId: 'Actor.abc', characterName: 'Harvey' }] })
  expect(resolveTarget('Actor.abc')).toEqual({ externalId: 'Actor.abc' })
  expect(resolveTarget('Harvey')).toEqual({ characterName: 'Harvey' })
  expect(resolveTarget({ uuid: 'Scene.x.Token.y', actor: actorWith(1) })).toEqual({ externalId: 'Actor.abc', characterName: 'Harvey' })
  expect(() => resolveTarget(undefined)).toThrow('Tenebrisona')
})

it('starts each combat once, and ends with the last', () => {
  const tracker = createCombatTracker()
  tracker.seed([{ id: 'old', round: 2 }])
  expect(tracker.observe({ id: 'old', round: 3 })).toBeNull()
  expect(tracker.observe({ id: 'new', round: 0 })).toBeNull()
  expect(tracker.observe({ id: 'new', round: 1 })).toEqual({ type: 'combat.start' })
  expect(tracker.observe({ id: 'new', round: 2 })).toBeNull()
  expect(tracker.remove({ id: 'old' })).toBeNull()
  expect(tracker.remove({ id: 'never' })).toBeNull()
  expect(tracker.remove({ id: 'new' })).toEqual({ type: 'combat.end' })
})

describe('pushed roll', () => {
  const roll = (baseDie, unitDie, extra = {}) => ({ rolled: true, baseDie, unitDie, bonusDice: [], penaltyDice: [], ...extra })
  const push = (last, pool = {}) => {
    const dicePool = { threshold: 50, difficulty: 1, currentPoolModifier: 0, flatDiceModifier: 0, flatThresholdModifier: 0, luckSpent: 0, rolledDice: [roll(9, 1), last], ...pool }
    const flags = { CoC7: { load: { as: 'CoC7Check', dicePool } } }
    return pushedRollOf({ flags }, { flags })
  }

  it('is counted as the system does', () => {
    expect(push(roll(4, 5))).toEqual({ result: 'success' })
    expect(push(roll(5, 1))).toEqual({ result: 'fail' })
    // 10 and 10 are 00 and 0: a hundred
    expect(push(roll(10, 10), { threshold: 120 })).toEqual({ result: 'fail' })
    expect(push(roll(10, 1), { difficulty: 4 })).toEqual({ result: 'success' })
    expect(push(roll(3, 5), { difficulty: 2 })).toEqual({ result: 'fail' })
    expect(push(roll(1, 10), { difficulty: 3 })).toEqual({ result: 'success' })
    expect(push(roll(8, 5, { bonusDice: [2] }), { currentPoolModifier: 1 })).toEqual({ result: 'success' })
    expect(push(roll(2, 5, { penaltyDice: [8] }), { currentPoolModifier: -1 })).toEqual({ result: 'fail' })
    expect(push(roll(5, 5), { luckSpent: 5 })).toEqual({ result: 'success' })
    expect(push(roll(9, 9), { setSuccess: true })).toEqual({ result: 'success' })
    expect(push(roll(1, 1), { difficulty: 9 })).toEqual({ result: 'fail' })
  })

  it('has no result when the card does not tell', () => {
    expect(push(roll(1, 1), { difficulty: -1 })).toEqual({ result: null })
    expect(push(roll(1, 1), { threshold: undefined })).toEqual({ result: null })
  })

  it('is only the update that brings the second roll', () => {
    expect(push({ ...roll(1, 1), rolled: false })).toBeNull()
    const flags = { CoC7: { load: { as: 'CoC7Check', dicePool: { rolledDice: [roll(1, 1), roll(1, 1)] } } } }
    expect(pushedRollOf({ flags }, { flags: { CoC7: { load: { dicePool: { luckSpent: 3 } } } } })).toBeNull()
    expect(pushedRollOf({ flags: {} }, { content: 'x' })).toBeNull()
  })
})

it('lets only one Keeper speak', () => {
  const [a, b, player] = [{ id: 'a', isGM: true, active: true }, { id: 'b', isGM: true, active: true }, { id: '0', isGM: false, active: true }]
  expect(isSpeaker(a, { activeGM: a })).toBe(true)
  expect(isSpeaker(b, { activeGM: a })).toBe(false)
  expect(isSpeaker(a, { activeGM: null })).toBe(false)
  expect(isSpeaker(a, new Set([player, b, a]))).toBe(true)
  expect(isSpeaker(b, new Set([player, b, a]))).toBe(false)
  expect(isSpeaker(player, new Set([player]))).toBe(false)
})
