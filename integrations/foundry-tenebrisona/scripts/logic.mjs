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

export function partyOf(actors) {
  const members = [...actors].filter((actor) => isInvestigator(actor) && nameOf(actor) !== '').slice(0, MAX_PARTY)
  return { type: 'party.sync', members: members.map(targetOf) }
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

const POOL_PATH = 'flags.CoC7.load.dicePool'

/** The same count as `CoC7DicePool` of the system: the tens that count, the unit, the flat modifier and the Luck spent. */
function totalOf(pool, roll) {
  const extra = Number(pool.currentPoolModifier ?? 0)
  const tens = [roll.baseDie, ...(extra < 0 ? roll.penaltyDice : roll.bonusDice).slice(0, Math.abs(extra))]
  const unit = roll.unitDie % 10
  const values = tens.map((die) => (die % 10) * 10 + unit || 100)
  const total = extra < 0 ? Math.max(...values) : Math.min(...values)
  return Math.min(100, Math.max(1, total + Number(pool.flatDiceModifier ?? 0) - Number(pool.luckSpent ?? 0)))
}

/**
 * When this update of a chat message is a pushed roll of CoC7 (from version 8 on, where the second roll joins
 * the first one in the same message), `{ result }`: 'success', 'fail', or null when the card does not tell. Otherwise, null.
 */
export function pushedRollOf(message, changed) {
  if (message?.flags?.CoC7?.load?.as !== 'CoC7Check' || valueAt(changed, `${POOL_PATH}.rolledDice`) === undefined) return null
  const pool = valueAt(message, POOL_PATH)
  const rolls = Array.isArray(pool?.rolledDice) ? pool.rolledDice.filter((roll) => roll?.rolled === true) : []
  if (rolls.length < 2) return null
  if (typeof pool.setSuccess === 'boolean') return { result: pool.setSuccess ? 'success' : 'fail' }

  const threshold = Number(pool.threshold ?? NaN) + Number(pool.flatThresholdModifier ?? 0)
  const total = totalOf(pool, rolls.at(-1))
  if (!Number.isFinite(threshold) || !Number.isFinite(total) || !(pool.difficulty >= 1)) return { result: null }
  const limit = { 1: threshold, 2: Math.floor(threshold / 2), 3: Math.floor(threshold / 5), 4: 1 }[pool.difficulty]
  if (limit === undefined) return { result: 'fail' }
  return { result: total === 1 || (total <= limit && total < 100) ? 'success' : 'fail' }
}

/** Only one Keeper speaks, even with several connected. */
export function isSpeaker(user, users) {
  if (!user?.isGM) return false
  if (users.activeGM !== undefined) return users.activeGM === user || users.activeGM?.id === user.id
  const [first] = [...users].filter(({ isGM, active }) => isGM && active).sort((a, b) => (a.id < b.id ? -1 : 1))
  return first?.id === user.id
}
