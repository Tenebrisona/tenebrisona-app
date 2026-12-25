import { describe, expect, it } from 'vitest'
import {
  createCombatTracker, createSanityTracker, isInvestigator, isSpeaker, newPushedRollOf, partyOf, pushedRollOf, readSanity, resolveTarget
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
    .toEqual({ type: 'party.sync', members: [{ externalId: 'Actor.abc', characterName: 'Harvey', sanity: 1 }] })
  expect(resolveTarget('Actor.abc')).toEqual({ externalId: 'Actor.abc' })
  expect(resolveTarget('Harvey')).toEqual({ characterName: 'Harvey' })
  expect(resolveTarget({ uuid: 'Scene.x.Token.y', actor: actorWith(1) })).toEqual({ externalId: 'Actor.abc', characterName: 'Harvey' })
  expect(() => resolveTarget(undefined)).toThrow('Tenebrisona')
})

it('tells what the sheet has, so that the Keeper can import it', () => {
  const only = (extra, users) => partyOf([actorWith(55, extra)], users).members[0]
  const who = { externalId: 'Actor.abc', characterName: 'Harvey', sanity: 55 }
  const mythos = { flags: { CoC7: { cocidFlag: { id: 'i.skill.cthulhu-mythos' } } }, system: { value: '7' } }
  expect(only({ items: [{}, mythos] })).toEqual({ ...who, mythos: 7 })
  expect(only({ items: [{}] })).toEqual({ ...who, mythos: 0 })
  expect(only({ cthulhuMythosSkill: { value: 12 } })).toEqual({ ...who, mythos: 12 })
  expect(only({ cthulhuMythosSkill: { system: {} } })).toEqual(who)
  expect(partyOf([actorWith(null)]).members[0]).not.toHaveProperty('sanity')

  const users = [{ name: 'Keeper', isGM: true, character: { id: 'abc' } }, { name: 'Rui', isGM: false }, { name: 'Ana', isGM: false, character: { id: 'abc' } }]
  expect(only({ id: 'abc', testUserPermission: () => true }, users)).toMatchObject({ playerName: 'Ana' })
  expect(only({ id: 'other', testUserPermission: () => true }, users)).toMatchObject({ playerName: 'Rui' })
  expect(only({ id: 'other', testUserPermission: () => false }, users)).not.toHaveProperty('playerName')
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

/** One test for each card that the versions of the system write, with the fields that its source writes. */
describe('pushed roll on the other cards', () => {
  const roll = (baseDie, unitDie, rolled = true) => ({ rolled, baseDie, unitDie, bonusDice: [], penaltyDice: [] })
  const check = (threshold, extra = {}) => ({ threshold, difficulty: 1, flatDiceModifier: 0, flatThresholdModifier: 0, poolModifier: 0, ...extra })
  const key = 'Actor/abc'

  it('counts each check of a combined card with the same dice (version 8 on)', () => {
    const push = (combinedType, rolls, last = roll(4, 5)) => {
      const dicePool = { luckSpent: 0, rolledDice: [roll(9, 1), last] }
      const flags = { CoC7: { load: { as: 'CoC7ChatCombinedMessage', combinedType, actorRolls: { [key]: { dicePool, rolls } } } } }
      return pushedRollOf({ flags }, { flags: { CoC7: { load: { actorRolls: { [key]: { dicePool: { rolledDice: dicePool.rolledDice } } } } } } })
    }
    expect(push('all', [check(50), check(60)])).toEqual({ result: 'success' })
    expect(push('all', [check(50), check(40)])).toEqual({ result: 'fail' })
    expect(push('any', [check(50), check(40)])).toEqual({ result: 'success' })
    expect(push('any', [check(20), check(40)])).toEqual({ result: 'fail' })
    // Each check has its own difficulty and modifiers
    expect(push('all', [check(50), check(60, { difficulty: 2 })])).toEqual({ result: 'fail' })
    expect(push('all', [check(50), check(40, { flatThresholdModifier: 10 })])).toEqual({ result: 'success' })
    // Without a rule the Keeper is who joins them
    expect(push('', [check(50), check(40)])).toEqual({ result: null })
    expect(push('', [check(50), check(60)])).toEqual({ result: 'success' })
    expect(push('all', [check(50), check(60, { difficulty: -1 })])).toEqual({ result: null })
    expect(push('all', [check(50)], roll(1, 1, false))).toBeNull()
  })

  it('counts who pushed in an opposed card (version 8 on)', () => {
    const poolOf = (last) => ({ threshold: 50, difficulty: 1, currentPoolModifier: 0, flatDiceModifier: 0, flatThresholdModifier: 0, luckSpent: 0, rolledDice: [roll(9, 1), last] })
    const actorRolls = { 'Actor/a': { dicePool: poolOf(roll(8, 8)) }, 'Actor/b': { dicePool: poolOf(roll(2, 2)) } }
    const message = { flags: { CoC7: { load: { as: 'CoC7ChatOpposedMessage', actorRolls } } } }
    const changeOf = (which, dicePool) => ({ flags: { CoC7: { load: { actorRolls: { [which]: { dicePool } } } } } })
    expect(pushedRollOf(message, changeOf('Actor/a', { rolledDice: [] }))).toEqual({ result: 'fail' })
    expect(pushedRollOf(message, changeOf('Actor/b', { rolledDice: [] }))).toEqual({ result: 'success' })
    expect(pushedRollOf(message, changeOf('Actor/b', { luckSpent: 4 }))).toBeNull()
  })

  it('reads the combined and opposed cards of version 7', () => {
    const pushed = (group, statuses) => pushedRollOf(
      { flags: { CoC7: { 'group-message': group } } }, { flags: { CoC7: { 'group-message': { rollStatuses: statuses } } } })
    const completed = { pushing: true, isSuccess: true, isFailure: false }
    const statuses = { 0: { completed }, 1: { completed: { pushing: true, isSuccess: false, isFailure: true } } }
    expect(pushed({ type: 'combined', wasPushed: true, isSuccess: false, isFailure: true, rollStatuses: statuses }, statuses)).toEqual({ result: 'fail' })
    expect(pushed({ type: 'opposed', rollStatuses: statuses }, { 0: { completed } })).toEqual({ result: 'success' })
    expect(pushed({ type: 'opposed', rollStatuses: statuses }, { 1: { completed: { pushing: true } } })).toEqual({ result: 'fail' })
    expect(pushed({ type: 'opposed', rollStatuses: { 0: { completed: { pushing: true } } } }, { 0: { completed: { pushing: true } } })).toEqual({ result: null })
    // The first roll, and Luck spent on a roll that was already pushed
    expect(pushed({ type: 'opposed', rollStatuses: statuses }, { 0: { completed: { pushing: false } } })).toBeNull()
    expect(pushed({ type: 'opposed', rollStatuses: statuses }, { 0: { completed: { totalLuckSpent: 3 } } })).toBeNull()
  })

  it('knows the message that version 7 creates for one person', () => {
    const created = (coc7Result) => newPushedRollOf({ flags: { CoC7: { type: 'rollCard' } }, rolls: [{ options: { coc7Result } }] })
    expect(created({ pushed: true, passed: true, difficultySet: true })).toEqual({ result: 'success' })
    expect(created({ pushed: true, passed: false, difficultySet: true })).toEqual({ result: 'fail' })
    expect(created({ pushed: true, passed: true, difficultySet: false })).toEqual({ result: null })
    expect(created({ pushed: false, passed: true, difficultySet: true })).toBeNull()
  })

  it('reads the page of the older cards, that have only it', () => {
    const created = (pushing, level, difficulty) => newPushedRollOf({
      flags: { CoC7: { type: 'rollCard' } }, content: `<div class="roll" data-pushing="${pushing}" data-success-level="${level}" data-difficulty="${difficulty}"></div>`
    })
    expect(created('true', 2, 1)).toEqual({ result: 'success' })
    expect(created('true', 1, 2)).toEqual({ result: 'fail' })
    expect(created('true', -99, 1)).toEqual({ result: 'fail' })
    expect(created('true', 1, -1)).toEqual({ result: null })
    expect(created('true', '', 1)).toEqual({ result: null })
    expect(created('false', 2, 1)).toBeNull()
    expect(newPushedRollOf({ content: '<b data-pushing="true">of another system</b>' })).toBeNull()
    expect(newPushedRollOf({ flags: { CoC7: { load: { as: 'CoC7Check' } } }, content: '<b data-pushing="true"></b>' })).toBeNull()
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
