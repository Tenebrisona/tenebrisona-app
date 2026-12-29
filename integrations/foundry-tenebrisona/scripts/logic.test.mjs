import { describe, expect, it } from 'vitest'
import {
  boutKindOf, createChaseTracker, createCombatTracker, createConditionTracker, createPushTracker, createSanCheckTracker, createSanityTracker, cuePattern,
  hasPassed, isInvestigator, isMythosSkill, isSpeaker, parseCue, partyOf, readMythos, readSanity, resolveTarget, sceneEventsOf
} from './logic.mjs'

/** Each call is a table that saw nothing yet. */
const pushedRollOf = (message, changed) => createPushTracker().observe(message, changed)
const newPushedRollOf = (message) => createPushTracker().observe(message)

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
    expect(update(55)).toEqual([{ type: 'sanity.loss', ...target, points: 5 }])
    expect(update(55)).toEqual([])
    expect(update(57, { 'system.attribs.san.value': 57 })).toEqual([{ type: 'sanity.gain', ...target, points: 2 }])
    // The maximum fell and took the points with it
    expect(update(50, { name: 'x' })).toEqual([])
    expect(update(49)).toMatchObject([{ points: 1 }])
  })

  it('says nothing about who had none, nor about who is not of a player', () => {
    const tracker = createSanityTracker()
    tracker.seed([actorWith(null)])
    // A sheet that was just filled: the first Sanity is the one that counts, and no gain
    expect(tracker.observe(actorWith(60), changeTo(60))).toEqual([{ type: 'investigator.sync', externalId: 'Actor.abc', characterName: 'Harvey', sanity: 60 }])
    for (const extra of [{ type: 'npc' }, { hasPlayerOwner: false }, { isToken: true }]) {
      expect(isInvestigator(actorWith(60, extra))).toBe(false)
      expect(tracker.observe(actorWith(10, extra), changeTo(10))).toEqual([])
    }
    const marked = (investigator, extra) => isInvestigator(actorWith(60, { flags: { 'tenebrisona-vtt': { investigator } }, ...extra }))
    expect([marked(true, { hasPlayerOwner: false }), marked(false), marked(true, { type: 'npc' })]).toEqual([true, false, false])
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

/** An item of version 9: reading `value` of the item itself is deprecated. */
const mythosItem = (value, extra = { flags: { CoC7: { cocidFlag: { id: 'i.skill.cthulhu-mythos' } } } }) => ({
  type: 'skill', name: 'Cthulhu Mythos', system: { value }, ...extra, get value() { throw new Error('deprecated') }
})

describe('Cthulhu Mythos', () => {
  it('is read from the data of the item, by its mark or by its name', () => {
    expect(readMythos({ items: [mythosItem(7)] })).toBe(7)
    expect(readMythos({ cthulhuMythosSkill: mythosItem('12') })).toBe(12)
    for (const name of ['Cthulhu Mythos', 'Mythos de Cthulhu', 'Mitos de Cthulhu', 'Mythe de Cthulhu']) {
      expect(readMythos({ items: [{ type: 'skill', name: 'Ocultismo', system: { value: 50 } }, mythosItem(3, { name })] })).toBe(3)
    }
    expect(isMythosSkill({ type: 'book', name: 'Cthulhu Mythos' })).toBe(false)
    expect(isMythosSkill({ type: 'skill', name: 'Cthulhu Mythos', flags: { CoC7: { cocidFlag: { id: 'i.skill.occult' } } } })).toBe(false)
  })

  it('takes the maximum down without a false loss, and tells the loss that came with it', () => {
    const tracker = createSanityTracker()
    const actor = actorWith(60, { items: [mythosItem(0)] })
    const set = (mythos, san) => {
      actor.items = [mythosItem(mythos)]
      actor.system.attribs.san.value = san
    }
    const target = { externalId: 'Actor.abc', characterName: 'Harvey' }
    tracker.seed([actor])
    set(5, 60)
    expect(tracker.observe(actor)).toEqual([{ type: 'sanity.mythos', ...target, mythos: 5 }])
    // 99 - 45 = 54
    set(45, 54)
    expect(tracker.observe(actor, changeTo(54))).toEqual([{ type: 'sanity.mythos', ...target, mythos: 45 }])
    set(46, 50)
    expect(tracker.observe(actor, changeTo(50))).toEqual([{ type: 'sanity.mythos', ...target, mythos: 46 }, { type: 'sanity.loss', ...target, points: 3 }])
    set(40, 56)
    expect(tracker.observe(actor)).toEqual([{ type: 'sanity.mythos', ...target, mythos: 40 }, { type: 'sanity.gain', ...target, points: 6 }])
    expect(tracker.observe(actor)).toEqual([])
  })
})

describe('whether a roll passed', () => {
  const pool = (total, extra) => ({
    threshold: 50, difficulty: 1, rolledDice: [{ rolled: true, baseDie: Math.floor(total / 10) || 10, unitDie: total % 10 || 10 }], ...extra
  })

  it('fails at 96 below 50, only at 100 from 50 on, and always passes with 1', () => {
    expect(hasPassed(pool(96, { threshold: 49, flatThresholdModifier: 60 }))).toBe(true)
    for (const total of [96, 97, 98, 99]) {
      expect(hasPassed(pool(total, { threshold: 49 }))).toBe(false)
      expect(hasPassed(pool(total, { threshold: 99 }))).toBe(true)
    }
    expect(hasPassed(pool(100, { threshold: 150 }))).toBe(false)
    for (const difficulty of [1, 2, 3, 4]) expect(hasPassed(pool(1, { threshold: 1, difficulty }))).toBe(true)
  })

  it('knows the impossible difficulty, the unknown one, and the dice that nobody rolled', () => {
    expect(hasPassed(pool(1, { difficulty: 9 }))).toBe(false)
    for (const difficulty of [-1, 0, undefined]) expect(hasPassed(pool(1, { difficulty }))).toBeNull()
    expect(hasPassed({ threshold: 50, difficulty: 1, rolledDice: [] })).toBeNull()
  })

  const card = (as, load = {}, id = 'm') => {
    const flags = { CoC7: { load: { as, dicePool: pool(80, { rolledDice: [pool(90).rolledDice[0], pool(80).rolledDice[0]] }), ...load } } }
    return { id, flags }
  }

  it('follows the Keeper who forced a blind roll', () => {
    const push = (load) => pushedRollOf(card('CoC7Check', load), card('CoC7Check'))
    expect(push({ isForced: true, isForcedSuccess: true })).toEqual({ result: 'success' })
    expect(push({ isForced: true, isForcedFailure: true })).toEqual({ result: 'fail' })
    expect(push({ isForced: false, isForcedSuccess: true })).toEqual({ result: 'fail' })
  })

  it('tells each push once, also in the card of an obstacle, and forgets only the oldest', () => {
    const tracker = createPushTracker()
    const see = (as, id) => tracker.observe(card(as, {}, id), card(as, {}, id))
    expect(see('CoC7Check', 'a')).toEqual({ result: 'fail' })
    expect(see('CoC7Check', 'a')).toBeNull()
    expect(see('CoC7ChatChaseObstacle', 'b')).toEqual({ result: 'fail' })
    for (let i = 0; i < 198; i++) see('CoC7Check', `n${i}`)
    expect(see('CoC7Check', 'a')).toBeNull()
    see('CoC7Check', 'last')
    expect(see('CoC7Check', 'a')).toEqual({ result: 'fail' })
  })
})

describe('the conditions of the sheet', () => {
  const target = { externalId: 'Actor.abc', characterName: 'Harvey' }
  const sheet = (conditions = {}, dailyLoss = 0) => actorWith(50, {
    system: { attribs: { san: { value: 50, dailyLoss } }, conditions: Object.fromEntries(Object.entries(conditions).map(([key, value]) => [key, { value: true, ...value }])) }
  })
  const after = (...sheets) => {
    const tracker = createConditionTracker()
    tracker.seed([sheets[0]])
    return sheets.slice(1).map((actor) => tracker.observe(actor))
  }

  it('tells a death and a return, also when the party is told', () => {
    expect(after(sheet(), sheet({ dead: {} }), sheet({ dead: {} }), sheet())).toEqual([
      [{ type: 'investigator.status', ...target, isDead: true }], [], [{ type: 'investigator.status', ...target, isDead: false }]
    ])
    expect(partyOf([sheet({ dead: {} })]).members[0]).toMatchObject({ isDead: true })
    expect(partyOf([sheet()]).members[0]).not.toHaveProperty('isDead')
  })

  it('ends the bout or the insanity, whichever the condition was', () => {
    const bout = sheet({ tempoInsane: { realTime: true, duration: 4 } })
    expect(after(bout, sheet())).toEqual([[{ type: 'sanity.bout_end', ...target }]])
    expect(after(bout, sheet(), sheet({ tempoInsane: {} }), sheet())).toEqual([[{ type: 'sanity.bout_end', ...target }], [{ type: 'sanity.temporary_start', ...target }], [{ type: 'sanity.temporary_end', ...target }]])
    expect(after(sheet({ indefInsane: {} }), sheet())).toEqual([[{ type: 'sanity.indefinite_end', ...target }]])
  })

  it('ends the day when its losses go back to zero', () => {
    expect(after(sheet({}, 7), sheet({}, 9), sheet({}, 0), sheet({}, 0))).toEqual([[], [{ type: 'sanity.day_end', ...target }], []])
  })
})

describe('the Sanity card of version 9', () => {
  const target = { externalId: 'Actor.abc', characterName: 'Harvey' }
  const find = (uuid) => (uuid === 'Actor.abc' ? actorWith(50) : null)
  const cardOf = (load) => ({ id: 'm', flags: { CoC7: { load: { as: 'CoC7SanCheckCard', actorUuid: 'Actor.abc', ...load } } } })
  const changeOf = (load) => ({ flags: { CoC7: { load } } })
  const intPool = (unitDie) => ({ threshold: 5, difficulty: 1, rolledDice: [{ rolled: true, baseDie: 10, unitDie }] })

  it('tells the INT roll, the bout with its rounds, and the end, once each', () => {
    const tracker = createSanCheckTracker(find)
    const steps = [
      { intRolled: true, temporaryInsane: true },
      { boutOfMadnessResolved: true, boutRealTime: true, boutDuration: 7, boutResult: { name: '', description: '<b>Paranoia</b>: foge de todos', phobia: false, mania: false } },
      { boutOfMadnessOver: true }
    ]
    let load = {}
    const events = steps.map((step) => {
      load = { ...load, ...step }
      const first = tracker.observe(cardOf(load), changeOf(step))
      expect(tracker.observe(cardOf(load), changeOf(step))).toEqual([])
      return first
    })
    expect(events).toEqual([
      [{ type: 'sanity.int_check', ...target, passed: true }],
      [{ type: 'sanity.bout', ...target, kind: 'paranoia', rounds: 7 }],
      [{ type: 'sanity.bout_end', ...target }]
    ])
  })

  it('tells how the INT roll ended, and nothing when there was no roll', () => {
    const roll = (load) => createSanCheckTracker(find).observe(cardOf({ intRolled: true, ...load }), changeOf({ intRolled: true }))
    expect(roll({ memoryRepressed: true })).toMatchObject([{ passed: false }])
    expect(roll({ diceIntPool: intPool(3) })).toMatchObject([{ passed: true }])
    expect(roll({ diceIntPool: intPool(8) })).toMatchObject([{ passed: false }])
    // The system closes the roll of who lost less than 5
    expect(roll({ diceIntPool: { ...intPool(3), rolledDice: [] } })).toEqual([])
  })

  it('begins and ends a bout told in summary, and needs a bout to end one', () => {
    const over = { boutOfMadnessResolved: true, boutOfMadnessOver: true, boutSummary: true, boutDuration: 9, boutResult: false }
    expect(createSanCheckTracker(find).observe(cardOf(over), changeOf(over))).toEqual([{ type: 'sanity.bout', ...target }, { type: 'sanity.bout_end', ...target }])
    const noSanity = { boutOfMadnessOver: true, boutOfMadnessResolved: false }
    expect(createSanCheckTracker(find).observe(cardOf(noSanity), changeOf(noSanity))).toEqual([])
  })

  it('leaves alone an old card that changes for another reason, another card, and who is not of a player', () => {
    const load = { intRolled: true, temporaryInsane: true, boutOfMadnessResolved: true }
    expect(createSanCheckTracker(find).observe(cardOf(load), changeOf({ cardOpen: false }))).toEqual([])
    expect(createSanCheckTracker(find).observe(cardOf({ ...load, as: 'CoC7Check' }))).toEqual([])
    expect(createSanCheckTracker(find).observe(cardOf({ ...load, actorUuid: 'Actor.npc' }))).toEqual([])
  })

  it.each([
    ['amnesia', 'Amnésia', 'Amnesia'],
    ['psychosomatic_disability', 'Deficiência Psicossomática', 'Psychosomatic disability'],
    ['violence', 'Violência', 'Violence'],
    ['paranoia', 'Paranoia', 'Paranoia'],
    ['significant_person', 'Pessoa Significativa', 'Significant Person'],
    ['faint', 'Desmaio', 'Faint'],
    ['flee', 'Fuga em pânico', 'Flee in panic'],
    ['hysteria', 'Histeria física', 'Physical hysterics or emotional outburst'],
    ['phobia', 'Fobia', 'Phobia'],
    ['mania', 'Mania', 'Mania']
  ])('knows %s in Portuguese and in English', (kind, pt, en) => {
    for (const name of [pt, en, pt.toUpperCase()]) {
      expect(boutKindOf({ name, description: '' })).toBe(kind)
      expect(boutKindOf({ name: '', description: `<p>${name}: o investigador ataca com violência, ou violence</p>` })).toBe(kind)
    }
  })

  it('trusts the mark of a phobia or of a mania, and does not guess the others', () => {
    expect(boutKindOf({ phobia: true, mania: false, name: 'Medo de altura' })).toBe('phobia')
    expect(boutKindOf({ phobia: false, mania: true, name: 'Violência' })).toBe('mania')
    expect(boutKindOf({ name: '', description: 'O investigador acorda e tenta fugir.' })).toBe('flee')
    for (const result of [false, null, {}, { name: 'Roubado', description: 'Sem seus pertences.' }]) expect(boutKindOf(result)).toBeUndefined()
  })
})

describe('the chase of version 9', () => {
  const actors = { 'Actor.a': { hasPlayerOwner: true }, 'Actor.b': { hasPlayerOwner: true }, 'Actor.cult': { hasPlayerOwner: false } }
  const find = (uuid) => actors[uuid]
  const chase = ({ route = [['cult'], [], ['a'], []], chasers = ['cult'], started = true, ...system } = {}, id = 'c') => ({
    id, type: 'chase', parent: null,
    system: {
      started, vehicle: false, includeEscaped: false, ...system,
      participants: ['a', 'cult'].map((uuid) => ({ uuid, docUuid: `Actor.${uuid}`, chaser: chasers.includes(uuid) })),
      locations: { list: route.map((participants) => ({ participants })) }
    }
  })
  const auto = true

  it('starts on foot or by car, for who flees or hunts, at the smallest gap', () => {
    const start = (options) => createChaseTracker(find).observe(chase(options))
    expect(start()).toEqual([{ type: 'chase.start', role: 'flee', style: 'foot', distance: 2, auto }])
    expect(start({ vehicle: true, chasers: ['a'] })).toEqual([{ type: 'chase.start', role: 'pursue', style: 'vehicle', distance: 2, auto }])
    expect(start({ route: [['cult'], [], [], [], [], [], [], ['a']] })).toMatchObject([{ distance: 5 }])
    expect(start({ route: [] })).toEqual([{ type: 'chase.start', role: 'flee', style: 'foot', auto }])
    expect(start({ started: false })).toEqual([])
    expect(createChaseTracker(find).observe({ ...chase(), parent: {} })).toEqual([])
  })

  it('moves only when the distance changes', () => {
    const tracker = createChaseTracker(find)
    tracker.observe(chase())
    expect(tracker.observe(chase())).toEqual([])
    expect(tracker.observe(chase({ route: [[], ['cult'], ['a']] }))).toEqual([{ type: 'chase.distance', distance: 1, auto }])
    expect(tracker.observe(chase({ route: [[], [], ['a', 'cult']] }))).toEqual([])
    expect(tracker.observe(chase({ started: true }, 'another'))).toMatchObject([{ type: 'chase.start' }])
    expect(tracker.observe(chase({ started: false }))).toEqual([])
  })

  it('leaves the current chase alone when an old one, that nobody ended, changes', () => {
    const tracker = createChaseTracker(find)
    expect(tracker.observe(chase({}, 'old'), { name: 'x' })).toEqual([])
    tracker.observe(chase())
    expect(tracker.observe(chase({}, 'old'), { name: 'x' })).toEqual([])
    expect(tracker.remove({ id: 'c' })).toMatchObject([{ type: 'chase.end' }])
  })

  it('ends as it was before the system emptied the route', () => {
    const endAfter = (options, finish = (tracker) => tracker.observe(chase({ started: false, route: [] }))) => {
      const tracker = createChaseTracker(find)
      tracker.observe(chase(options))
      return finish(tracker)
    }
    expect(endAfter()).toEqual([{ type: 'chase.end', outcome: 'aborted', auto }])
    expect(endAfter({ route: [[], ['a', 'cult']] })).toMatchObject([{ outcome: 'caught' }])
    const atTheEnd = [['cult'], [], [], ['a']]
    expect(endAfter({ route: atTheEnd, includeEscaped: true })).toMatchObject([{ outcome: 'escaped' }])
    expect(endAfter({ route: atTheEnd })).toMatchObject([{ outcome: 'aborted' }])
    expect(endAfter({}, (tracker) => tracker.remove({ id: 'c' }))).toMatchObject([{ outcome: 'aborted' }])
    expect(endAfter({}, (tracker) => tracker.remove({ id: 'other' }))).toEqual([])
  })

  it('follows a chase that was already going on, without starting it again', () => {
    const tracker = createChaseTracker(find)
    tracker.seed([{ id: 'x', type: 'weapon' }, chase()])
    expect(tracker.observe(chase())).toEqual([])
    expect(tracker.observe(chase({ route: [['cult'], ['a']] }))).toMatchObject([{ type: 'chase.distance', distance: 1 }])
  })

  it('tells how an obstacle ended, once', () => {
    const roll = (unitDie) => ({ threshold: 5, difficulty: 1, rolledDice: [{ rolled: true, baseDie: 10, unitDie }] })
    const see = (load, tracker = createChaseTracker(find)) => {
      const flags = { CoC7: { load: { as: 'CoC7ChatChaseObstacle', ...load } } }
      return tracker.observeCard({ id: 'm', flags }, { flags: { CoC7: { load } } })
    }
    expect(see({ dicePool: roll(2) })).toEqual([{ type: 'chase.obstacle', result: 'cleared', movesDistance: false, auto }])
    expect(see({ dicePool: roll(9) })).toMatchObject([{ result: 'failed' }])
    expect(see({ dicePool: { ...roll(9), rolledDice: [] } })).toEqual([])
    expect(see({ obstacleDamageRolled: true, obstacleDestroyed: true })).toMatchObject([{ result: 'cleared' }])
    expect(see({ obstacleDamageRolled: true, obstacleDestroyed: false })).toMatchObject([{ result: 'failed' }])
    const tracker = createChaseTracker(find)
    see({ dicePool: roll(9) }, tracker)
    expect(see({ dicePool: roll(9), cardResolved: true }, tracker)).toEqual([])
    // Luck spent on it afterwards
    const flags = { CoC7: { load: { as: 'CoC7ChatChaseObstacle', dicePool: { ...roll(9), luckSpent: 4 } } } }
    const spend = () => tracker.observeCard({ id: 'm', flags }, { flags: { CoC7: { load: { dicePool: { luckSpent: 4 } } } } })
    expect(spend()).toMatchObject([{ result: 'cleared' }])
    expect(spend()).toEqual([])
  })
})

it('reads what a map asks for', () => {
  expect(sceneEventsOf({ sceneName: ' O Porão ', mythosLevel: '2' })).toEqual([{ type: 'mythos.level', level: 2 }, { type: 'scene.play', nameOrId: 'O Porão' }])
  for (const flags of [undefined, {}, { sceneName: '', mythosLevel: '' }, { mythosLevel: 4 }]) expect(sceneEventsOf(flags)).toEqual([])
})

describe('a cue in a journal', () => {
  it('is found with and without a label', () => {
    const found = [...'Leia. @Tenebrisona[scene:O Porão]{Descer} e @tenebrisona[stop], mas não @Tenebrisona[].'.matchAll(cuePattern())]
    expect(found.map(([, cue, label]) => [cue, label])).toEqual([['scene:O Porão', 'Descer'], ['stop', undefined]])
  })

  it.each([
    ['scene:Porão', { type: 'scene.play', nameOrId: 'Porão' }],
    ['scene: Ato 2: O Porão ', { type: 'scene.play', nameOrId: 'Ato 2: O Porão' }],
    ['mythos:2', { type: 'mythos.level', level: 2 }],
    ['vacuum:on', { type: 'mythos.vacuum', active: true }],
    ['Vacuum:OFF', { type: 'mythos.vacuum', active: false }],
    ['chase:foot:3', { type: 'chase.start', style: 'foot', distance: 3 }],
    ['chase:vehicle', { type: 'chase.start', style: 'vehicle' }],
    ['chase:end', { type: 'chase.end', outcome: 'aborted' }],
    ['chase:end:caught', { type: 'chase.end', outcome: 'caught' }],
    ['stop', { type: 'audio.stop_all' }]
  ])('reads %s', (text, event) => expect(parseCue(text)).toEqual(event))

  it.each(['', 'scene:', 'scene', 'mythos:4', 'mythos', 'vacuum', 'vacuum:maybe', 'chase', 'chase:boat', 'chase:foot:9', 'chase:end:won', 'stop:now', 'sanity:5', null])(
    'refuses %s', (text) => expect(parseCue(text)).toBeNull())
})
