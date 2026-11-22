/** What the module decides, without touching Foundry VTT, so that it can be tested. */

export const MODULE_ID = 'tenebrisona-vtt'
const MAX_POINTS = 99
const MAX_PARTY = 50
const MAX_NAME = 200
const SANITY_PATH = 'system.attribs.san.value'

/** Changes may come as nested objects or with the whole path as one key. */
function valueAt(object, path) {
  if (object && Object.hasOwn(object, path)) return object[path]
  return path.split('.').reduce((value, key) => value?.[key], object)
}

/** Sanity points of an actor of the CoC7 system, or null when it has none. */
export function readSanity(actor) {
  const value = valueAt(actor, SANITY_PATH)
  if (value === null || value === undefined || value === '') return null
  const points = Math.trunc(Number(value))
  return Number.isFinite(points) ? points : null
}

/** The character of a player. A token without a link to its actor is a copy, and does not count. */
export const isInvestigator = (actor) => actor?.type === 'character' && !actor.isToken && actor.hasPlayerOwner === true

const nameOf = (actor) => String(actor.name ?? '').trim().slice(0, MAX_NAME)

export function targetOf(actor) {
  const characterName = nameOf(actor)
  return { externalId: actor.uuid, ...(characterName && { characterName }) }
}

/** Takes an actor, `{ externalId, characterName }`, the uuid of an actor or the name of a character. */
export function resolveTarget(target) {
  if (typeof target === 'string') return /^Actor\.\w+$/.test(target) ? { externalId: target } : { characterName: target }
  if (target?.uuid) return targetOf(target.actor ?? target)
  if (target?.externalId || target?.characterName) return { externalId: target.externalId, characterName: target.characterName }
  throw new TypeError('Tenebrisona: tell who, with an actor, its uuid or the name of the character')
}

const asPoints = (value) => {
  const points = value === null || value === undefined || value === '' ? NaN : Math.trunc(Number(value))
  return Number.isFinite(points) ? Math.min(MAX_POINTS, Math.max(0, points)) : null
}

/** The Cthulhu Mythos skill of an actor of the CoC7 system, or null when it does not tell. */
export function readMythos(actor) {
  const items = [...(actor?.items ?? [])]
  const skill = actor?.cthulhuMythosSkill ?? items.find((item) => item?.flags?.CoC7?.cocidFlag?.id === 'i.skill.cthulhu-mythos')
  // A sheet without the skill has none of it
  if (!skill) return items.length > 0 ? 0 : null
  return asPoints(skill.value ?? skill.system?.value)
}

/** Whose character it is, or else the first player that may use it. */
function playerOf(actor, users) {
  const players = [...users].filter((user) => !user.isGM)
  const player = players.find((user) => user.character?.id !== undefined && user.character.id === actor.id) ??
    players.find((user) => actor.testUserPermission?.(user, 'OWNER'))
  return String(player?.name ?? '').trim().slice(0, MAX_NAME)
}

function memberOf(actor, users) {
  const sanity = asPoints(readSanity(actor))
  const mythos = readMythos(actor)
  const playerName = playerOf(actor, users)
  return { ...targetOf(actor), ...(sanity !== null && { sanity }), ...(mythos !== null && { mythos }), ...(playerName && { playerName }) }
}

export function partyOf(actors, users = []) {
  const members = [...actors].filter((actor) => isInvestigator(actor) && nameOf(actor) !== '').slice(0, MAX_PARTY)
  return { type: 'party.sync', members: members.map((actor) => memberOf(actor, users)) }
}

/**
 * Keeps the Sanity of each investigator, to know how much an update took or gave. The change may come
 * from the browser of a player, where `preUpdateActor` runs, so the Keeper compares with what they last saw.
 */
export function createSanityTracker() {
  const last = new Map()
  return {
    seed(actors) {
      last.clear()
      for (const actor of actors) if (isInvestigator(actor)) last.set(actor.uuid, readSanity(actor))
    },
    /** The event of this update, or null. Call it for every update, also when nothing will be sent. */
    observe(actor, changed) {
      if (!isInvestigator(actor)) return null
      const before = last.get(actor.uuid) ?? null
      const after = readSanity(actor)
      last.set(actor.uuid, after)
      // A maximum that changed also moves the points, and is not a loss
      if (valueAt(changed, SANITY_PATH) === undefined || before === null || after === null || before === after) return null
      return {
        type: after < before ? 'sanity.loss' : 'sanity.gain',
        ...targetOf(actor),
        points: Math.min(MAX_POINTS, Math.abs(after - before))
      }
    }
  }
}

/** One start for each combat, and an end only when no other goes on. */
export function createCombatTracker() {
  const started = new Set()
  return {
    seed(combats) {
      started.clear()
      for (const combat of combats) if (combat.round > 0) started.add(combat.id)
    },
    observe(combat) {
      if (!(combat.round > 0) || started.has(combat.id)) return null
      started.add(combat.id)
      return { type: 'combat.start' }
    },
    remove(combat) {
      return started.delete(combat.id) && started.size === 0 ? { type: 'combat.end' } : null
    }
  }
}

/** The dice of a pool that were already rolled. The second one is the pushed roll. */
const rolledOf = (pool) => (Array.isArray(pool?.rolledDice) ? pool.rolledDice.filter((roll) => roll?.rolled === true) : [])

/** The same count as `CoC7DicePool` of the system: the tens that count, the unit, the flat modifier and the Luck spent. */
function totalOf(pool, roll) {
  const extra = Number(pool.currentPoolModifier ?? 0)
  const tens = [roll.baseDie, ...((extra < 0 ? roll.penaltyDice : roll.bonusDice) ?? []).slice(0, Math.abs(extra))]
  const unit = roll.unitDie % 10
  const values = tens.map((die) => (die % 10) * 10 + unit || 100)
  const total = extra < 0 ? Math.max(...values) : Math.min(...values)
  return Math.min(100, Math.max(1, total + Number(pool.flatDiceModifier ?? 0) - Number(pool.luckSpent ?? 0)))
}

/** Whether the last roll of the pool passed, or null when the card does not tell. */
function hasPassed(pool) {
  if (typeof pool.setSuccess === 'boolean') return pool.setSuccess
  const threshold = Number(pool.threshold ?? NaN) + Number(pool.flatThresholdModifier ?? 0)
  const total = totalOf(pool, rolledOf(pool).at(-1))
  if (!Number.isFinite(threshold) || !Number.isFinite(total) || !(pool.difficulty >= 1)) return null
  const limit = { 1: threshold, 2: Math.floor(threshold / 2), 3: Math.floor(threshold / 5), 4: 1 }[pool.difficulty]
  return limit !== undefined && (total === 1 || (total <= limit && total < 100))
}

const answerOf = (passed) => ({ result: passed === null || passed === undefined ? null : passed ? 'success' : 'fail' })

/** Several checks with the same dice. Without a rule that joins them, only equal results have an answer. */
function joined(passes, rule) {
  const [first] = passes
  if (rule === 'any' && passes.includes(true)) return true
  if (rule === 'all' && passes.includes(false)) return false
  return passes.length > 0 && passes.every((passed) => passed === first) ? first : null
}

/** Version 8 on, one person: the second roll joins the first one in the same message. */
function pushOfCheck(load, changed) {
  if (valueAt(changed, 'flags.CoC7.load.dicePool.rolledDice') === undefined || rolledOf(load.dicePool).length < 2) return null
  return answerOf(hasPassed(load.dicePool))
}

/** Version 8 on, opposed and combined cards: one pool for each actor, and in the combined ones several checks for it. */
function pushOfGroup(load, changed) {
  const changes = valueAt(changed, 'flags.CoC7.load.actorRolls') ?? {}
  const roll = Object.entries(load.actorRolls ?? {})
    .find(([key, { dicePool }]) => changes[key]?.dicePool?.rolledDice !== undefined && rolledOf(dicePool).length >= 2)?.[1]
  if (!roll) return null
  if (load.as === 'CoC7ChatOpposedMessage') return answerOf(hasPassed(roll.dicePool))
  const checks = (roll.rolls ?? []).map(({ difficulty, flatDiceModifier, flatThresholdModifier, poolModifier, threshold }) =>
    hasPassed({ ...roll.dicePool, difficulty, flatDiceModifier, flatThresholdModifier, currentPoolModifier: poolModifier, threshold }))
  return answerOf(joined(checks, load.combinedType))
}

/** Before version 8, opposed and combined cards: each roll says that it was pushed, and how it ended. */
function pushOfOldGroup(group, changed) {
  const changes = valueAt(changed, 'flags.CoC7.group-message.rollStatuses') ?? {}
  // Luck spent later changes the same roll, and is not another push
  const which = Object.keys(changes).find((key) => changes[key]?.completed?.pushing === true)
  if (which === undefined) return null
  const passOf = ({ isSuccess, isFailure } = {}) => (isSuccess === true ? true : isFailure === true ? false : null)
  // The result of a combined card is of all its checks together
  return answerOf(passOf(group.type === 'combined' ? group : group.rollStatuses?.[which]?.completed))
}

/**
 * When this update of a chat message is a pushed roll of CoC7, `{ result }`: 'success', 'fail', or null when
 * the card does not tell. Otherwise, null.
 */
export function pushedRollOf(message, changed) {
  const flags = message?.flags?.CoC7
  switch (flags?.load?.as) {
    case 'CoC7Check':
      return pushOfCheck(flags.load, changed)
    case 'CoC7ChatOpposedMessage':
    case 'CoC7ChatCombinedMessage':
      return pushOfGroup(flags.load, changed)
  }
  return flags?.['group-message'] ? pushOfOldGroup(flags['group-message'], changed) : null
}

/** What the attributes of an old card say, without building its page. */
const dataOf = (content, name) => new RegExp(`\\bdata-${name}="([^"]*)"`).exec(content)?.[1]

/** Before version 8, one person: a pushed roll is a message of its own. The same answer as `pushedRollOf`. */
export function newPushedRollOf(message) {
  const flags = message?.flags?.CoC7
  if (!flags || flags.load) return null
  const result = message.rolls?.[0]?.options?.coc7Result
  if (result?.pushed === true) return answerOf(result.difficultySet === false ? null : result.passed)
  const content = String(message.content ?? '')
  if (dataOf(content, 'pushing') !== 'true') return null
  const [level, difficulty] = [dataOf(content, 'success-level'), dataOf(content, 'difficulty')].map((value) => (value ? Number(value) : NaN))
  return answerOf(Number.isFinite(level) && difficulty >= 1 ? level >= difficulty : null)
}

/** Only one Keeper speaks, even with several connected. */
export function isSpeaker(user, users) {
  if (!user?.isGM) return false
  if (users.activeGM !== undefined) return users.activeGM === user || users.activeGM?.id === user.id
  const [first] = [...users].filter(({ isGM, active }) => isGM && active).sort((a, b) => (a.id < b.id ? -1 : 1))
  return first?.id === user.id
}
