/** What the module decides, without touching Foundry VTT, so that it can be tested. */

export const MODULE_ID = 'tenebrisona-vtt'
const MAX_POINTS = 99
const MAX_PARTY = 50
const MAX_NAME = 200
const MAX_LABEL = 100
const SANITY_PATH = 'system.attribs.san.value'
const MYTHOS_SKILL = 'i.skill.cthulhu-mythos'

/** Changes may come as nested objects or with the whole path as one key. */
function valueAt(object, path) {
  if (object && Object.hasOwn(object, path)) return object[path]
  return path.split('.').reduce((value, key) => value?.[key], object)
}

/** Without accents, case or repeated spaces. */
const plain = (value) => String(value ?? '').normalize('NFD').replace(/\p{M}/gu, '').toLowerCase().replace(/\s+/g, ' ').trim()

/** Remembers what was already told, and forgets the oldest. */
function createMemory(limit = 200) {
  const seen = new Set()
  /** Whether this is the first time. */
  return (key) => {
    if (seen.has(key)) return false
    seen.add(key)
    if (seen.size > limit) seen.delete(seen.values().next().value)
    return true
  }
}

/** Sanity points of an actor of the CoC7 system, or null when it has none. */
export function readSanity(actor) {
  const value = valueAt(actor, SANITY_PATH)
  if (value === null || value === undefined || value === '') return null
  const points = Math.trunc(Number(value))
  return Number.isFinite(points) ? points : null
}

/** A sheet that may be an investigator. A token without a link to its actor is a copy, and is not one by itself. */
export const isCharacter = (actor) => actor?.type === 'character' && !actor.isToken

/** The flag of the sheet where the Keeper says whether it takes part. Without it, who belongs to a player does. */
export const INVESTIGATOR_FLAG = 'investigator'
export const isInvestigator = (actor) => isCharacter(actor) && (actor.flags?.[MODULE_ID]?.[INVESTIGATOR_FLAG] ?? actor.hasPlayerOwner === true) === true

/** The actor of the sidebar behind this one, which may be the copy of a token without a link. */
export const baseActorOf = (actor) =>
  actor?.isToken === true ? actor.baseActor ?? actor.token?.baseActor ?? globalThis.game?.actors?.get?.(actor.id) ?? null : actor ?? null

/** The investigator that this actor, or this copy of one, is about. Null for a monster or another character of the Keeper. */
export function investigatorOf(actor) {
  const base = baseActorOf(actor)
  return isInvestigator(base) ? base : null
}

/** The copies of investigators on the maps: what they lose must be compared with what they had. */
export function unlinkedInvestigators(scenes, actors) {
  const ours = new Set([...actors].filter(isInvestigator).map(({ id }) => id))
  return [...scenes].flatMap(({ tokens }) => [...(tokens ?? [])])
    .filter(({ actorLink, actorId }) => actorLink === false && ours.has(actorId)).map(({ actor }) => actor).filter((actor) => actor?.isToken === true)
}

const nameOf = (actor) => String(actor.name ?? '').trim().slice(0, MAX_NAME)

export function targetOf(actor) {
  const characterName = nameOf(actor)
  return { externalId: actor.uuid, ...(characterName && { characterName }) }
}

/** Takes an actor, `{ externalId, characterName }`, the uuid of an actor or the name of a character. */
export function resolveTarget(target) {
  if (typeof target === 'string') return /^Actor\.\w+$/.test(target) ? { externalId: target } : { characterName: target }
  if (target?.uuid) {
    const actor = target.actor ?? target
    return targetOf(baseActorOf(actor) ?? actor)
  }
  if (target?.externalId || target?.characterName) return { externalId: target.externalId, characterName: target.characterName }
  throw new TypeError('Tenebrisona: tell who, with an actor, its uuid or the name of the character')
}

const asPoints = (value) => {
  const points = value === null || value === undefined || value === '' ? NaN : Math.trunc(Number(value))
  return Number.isFinite(points) ? Math.min(MAX_POINTS, Math.max(0, points)) : null
}

/** The Cthulhu Mythos skill, by its mark or, when somebody made it by hand, by its name in any language of the system. */
export function isMythosSkill(item) {
  const id = item?.flags?.CoC7?.cocidFlag?.id
  if (id) return id === MYTHOS_SKILL
  return (item?.type === undefined || item.type === 'skill') && /cthulhu/.test(plain(item?.name)) && /myth|mit[oi]/.test(plain(item?.name))
}

/** The Cthulhu Mythos skill of an actor of the CoC7 system, or null when it does not tell. */
export function readMythos(actor) {
  const items = [...(actor?.items ?? [])]
  const skill = actor?.cthulhuMythosSkill ?? items.find(isMythosSkill)
  // A sheet without the skill has none of it
  if (!skill) return items.length > 0 ? 0 : null
  // `value` of the item itself is deprecated since version 8, and warns each time that it is read
  return asPoints(skill.system?.value ?? skill.value)
}

const hasCondition = (actor, name) => actor?.system?.conditions?.[name]?.value === true

/** Whose character it is, or else the first player that may use it. */
function playerOf(actor, users) {
  const players = [...users].filter((user) => !user.isGM)
  const player = players.find((user) => user.character?.id !== undefined && user.character.id === actor.id) ??
    players.find((user) => actor.testUserPermission?.(user, 'OWNER'))
  return String(player?.name ?? '').trim().slice(0, MAX_NAME)
}

/** The mind, as the sheet has it. The sheet of a copy counts for who it copies. */
function mindOf(actor) {
  const sanity = asPoints(readSanity(actor))
  const mythos = readMythos(actor)
  const dayLoss = asPoints(actor.system?.attribs?.san?.dailyLoss)
  return {
    ...(sanity !== null && { sanity }), ...(mythos !== null && { mythos }), ...(dayLoss !== null && { dayLoss }),
    ...(hasCondition(actor, 'tempoInsane') && { isTemporary: true }), ...(hasCondition(actor, 'indefInsane') && { isIndefinite: true })
  }
}

/** What the Keeper sends by hand, to give Tenebrisona the values of this sheet. */
export const syncOf = (actor) => ({ type: 'investigator.sync', ...resolveTarget(actor), ...mindOf(actor) })

function memberOf(actor, users) {
  const playerName = playerOf(actor, users)
  return { ...targetOf(actor), ...mindOf(actor), ...(hasCondition(actor, 'dead') && { isDead: true }), ...(playerName && { playerName }) }
}

export function partyOf(actors, users = []) {
  const members = [...actors].filter((actor) => isInvestigator(actor) && nameOf(actor) !== '').slice(0, MAX_PARTY)
  return { type: 'party.sync', members: members.map((actor) => memberOf(actor, users)) }
}

/** What was last seen in each sheet, also in the copies that a token without a link has. */
function createSheetMemory(read) {
  const last = new Map()
  /** Of each investigator, the copies that were seen. */
  const copies = new Map()
  const keep = (actor, investigator, value) => {
    last.set(actor.uuid, value)
    if (actor === investigator) return
    if (!copies.has(investigator.uuid)) copies.set(investigator.uuid, new Map())
    copies.get(investigator.uuid).set(actor.uuid, actor)
  }
  return {
    seed(actors) {
      last.clear()
      copies.clear()
      for (const actor of actors) {
        const investigator = investigatorOf(actor)
        if (investigator) keep(actor, investigator, read(actor))
      }
    },
    /** A copy that has just come to a map: what it already has is not news. */
    see(actor) {
      const investigator = investigatorOf(actor)
      if (investigator) keep(actor, investigator, read(actor))
    },
    take(actor, investigator) {
      // A copy that was never seen started as the sheet that it copies
      const before = last.get(actor.uuid) ?? last.get(investigator.uuid)
      const after = read(actor, before)
      keep(actor, investigator, after)
      // What a copy does not have of its own follows the sheet, without an update of the copy
      if (actor === investigator) {
        for (const [uuid, copy] of copies.get(investigator.uuid) ?? []) last.set(uuid, read(copy.token?.actor ?? copy, last.get(uuid)))
      }
      return { before, after }
    }
  }
}

/**
 * Keeps the Sanity and the Cthulhu Mythos of each investigator, to know how much an update took or gave. The change may
 * come from the browser of a player, where `preUpdateActor` runs, so the Keeper compares with what they last saw.
 */
export function createSanityTracker() {
  const read = (actor) => ({ sanity: readSanity(actor), mythos: readMythos(actor) })
  const last = createSheetMemory(read)
  return {
    seed: last.seed,
    see: last.see,
    /**
     * The events of this update. Call it for every update of the actor and of its items, also when nothing will be
     * sent. An item changes the maximum Sanity without an update of its actor: `changed` is then empty.
     */
    observe(actor, changed = {}) {
      const investigator = investigatorOf(actor)
      if (!investigator) return []
      const { before, after } = last.take(actor, investigator)
      if (!before) return []
      const events = []
      const isNewMythos = after.mythos !== null && after.mythos !== before.mythos
      if (isNewMythos) events.push({ type: 'sanity.mythos', ...targetOf(investigator), mythos: after.mythos })
      // The sheet has just been filled: its first Sanity is no gain
      if (before.sanity === null && after.sanity !== null) return [...events, { type: 'investigator.sync', ...targetOf(investigator), sanity: after.sanity }]
      if (before.sanity === null || after.sanity === null) return events
      const hasRisen = isNewMythos && after.mythos > (before.mythos ?? 0)
      const isUpdate = valueAt(changed, SANITY_PATH) !== undefined
      // What the new maximum took is not a loss: the event above already takes it. A lower Mythos gives it back
      if (!isUpdate && !(isNewMythos && after.sanity > before.sanity)) return events
      const change = after.sanity - (hasRisen ? Math.min(before.sanity, MAX_POINTS - after.mythos) : before.sanity)
      if (change !== 0) {
        events.push({ type: change < 0 ? 'sanity.loss' : 'sanity.gain', ...targetOf(investigator), points: Math.min(MAX_POINTS, Math.abs(change)) })
      }
      return events
    }
  }
}

/** The conditions of the sheet, and the losses of the day, that the Keeper changes by hand or with the system. */
export function createConditionTracker() {
  const read = (actor, before) => {
    const isTemporary = hasCondition(actor, 'tempoInsane')
    return {
      isDead: hasCondition(actor, 'dead'),
      isTemporary,
      // The system forgets it in the same update that ends the bout
      isBout: isTemporary ? actor.system.conditions.tempoInsane.realTime === true : before?.isBout === true,
      isIndefinite: hasCondition(actor, 'indefInsane'),
      dayLoss: asPoints(actor.system?.attribs?.san?.dailyLoss) ?? 0
    }
  }
  const last = createSheetMemory(read)
  return {
    seed: last.seed,
    see: last.see,
    observe(actor) {
      const investigator = investigatorOf(actor)
      if (!investigator) return []
      const { before, after } = last.take(actor, investigator)
      if (!before) return []
      const target = targetOf(investigator)
      return [
        before.isDead !== after.isDead && { type: 'investigator.status', ...target, isDead: after.isDead },
        before.isTemporary && !after.isTemporary && { type: before.isBout ? 'sanity.bout_end' : 'sanity.temporary_end', ...target },
        !before.isTemporary && after.isTemporary && { type: 'sanity.temporary_start', ...target },
        before.isIndefinite && !after.isIndefinite && { type: 'sanity.indefinite_end', ...target },
        !before.isIndefinite && after.isIndefinite && { type: 'sanity.indefinite_start', ...target },
        before.dayLoss > 0 && after.dayLoss === 0 && { type: 'sanity.day_end', ...target }
      ].filter(Boolean)
    }
  }
}

/** The bouts of the table of the book, in the order of its dice. */
export const BOUTS = [
  'amnesia', 'psychosomatic_disability', 'violence', 'paranoia', 'significant_person', 'faint', 'flee', 'hysteria', 'phobia', 'mania'
]

/** The bouts of the two tables of the book, in Portuguese and in English, without accents. */
const BOUT_WORDS = [
  ['amnesia', /amnesia/],
  ['psychosomatic_disability', /psychosomatic|psicossomatic/],
  ['violence', /violen/],
  ['paranoia', /paranoi/],
  ['significant_person', /significant (person|people|other)|pessoas? (significativa|importante)/],
  ['faint', /\bfaint|desmai/],
  ['flee', /\bfle(e|es|eing|d)\b|\bfug(a|ir|indo)\b|\bfoge/],
  ['hysteria', /hysteri|histeri|emotional outburst|explos(ao|oes) emociona/],
  ['phobia', /phobia|fobia/],
  ['mania', /mania\b|maniac/]
]

/** The kind that the text names first, or undefined. */
function kindIn(text) {
  const found = BOUT_WORDS.map(([kind, words]) => ({ kind, at: text.search(words) })).filter(({ at }) => at !== -1)
  return found.sort((a, b) => a.at - b.at)[0]?.kind
}

/** Which bout the table of the system gave, or undefined for one that Tenebrisona does not know. */
export function boutKindOf(result) {
  if (result?.phobia === true) return 'phobia'
  if (result?.mania === true) return 'mania'
  const text = plain(String(result?.description ?? '').replace(/<[^>]*>/g, ' '))
  // A line of a table comes as "Name: description", and the description often names other bouts
  const [heading] = text.split(':', 1)
  return kindIn(plain(result?.name)) ?? kindIn(heading) ?? kindIn(text)
}

/** The bout of a Sanity card, with what Tenebrisona knows of it. */
export function boutOf(load) {
  const kind = boutKindOf(load.boutResult)
  // A bout told in summary lasts hours: Tenebrisona rolls the rounds of its sound
  const rounds = load.boutRealTime === true && Number.isInteger(load.boutDuration) && load.boutDuration >= 1 && load.boutDuration <= 10
    ? load.boutDuration : undefined
  return { ...(kind && { kind }), ...(rounds && { rounds }) }
}

/** For how long the update of the sheet and the one of its card may be apart. */
const RECEIPT_MS = 10_000

/** What Tenebrisona took from each Sanity card. The loss comes from the sheet, so it is joined to its card by who lost it. */
export function createReceipts(now = Date.now) {
  const taken = new Map()
  const losses = new Map()
  const cards = new Map()
  const isRecent = (entry) => entry !== undefined && now() - entry.at < RECEIPT_MS
  const add = (messageId, what) => {
    taken.set(messageId, new Set([...(taken.get(messageId) ?? []), what]))
    return true
  }
  return {
    /** Tenebrisona took a loss of this actor. Each of these three returns whether the seal of a card changed. */
    loss(externalId) {
      const card = cards.get(externalId)
      cards.delete(externalId)
      if (isRecent(card)) return add(card.id, 'loss')
      losses.set(externalId, { at: now() })
      return false
    },
    /** A card says that its loss was applied. */
    card(messageId, externalId) {
      const loss = losses.get(externalId)
      losses.delete(externalId)
      if (isRecent(loss)) return add(messageId, 'loss')
      cards.set(externalId, { id: messageId, at: now() })
      return false
    },
    bout: (messageId) => add(messageId, 'bout'),
    has: (messageId, what) => taken.get(messageId)?.has(what) === true
  }
}

/**
 * The Sanity card of version 9: the INT roll, the bout and its end. Each one is told once, when the update brings it, and
 * never from a card that was already there.
 */
export function createSanCheckTracker(findActor) {
  const isFirst = createMemory()
  return {
    /** `changed` is left out for a card that was just made. */
    observe(message, changed = message) {
      const load = message?.flags?.CoC7?.load
      if (load?.as !== 'CoC7SanCheckCard') return []
      const becomes = (key) => load[key] === true && valueAt(changed, `flags.CoC7.load.${key}`) === true
      const isNew = (key) => becomes(key) && isFirst(`${message.id}:${key}`)
      const actor = investigatorOf(findActor(load.actorUuid))
      if (!actor) return []
      const target = targetOf(actor)
      const events = []
      // The system also closes the INT roll of who has nothing to roll
      const passed = load.temporaryInsane === true ? true : load.memoryRepressed === true ? false
        : rolledOf(load.diceIntPool).length > 0 ? hasPassed(load.diceIntPool) : null
      if (passed !== null && isNew('intRolled')) events.push({ type: 'sanity.int_check', ...target, passed })
      if (isNew('boutOfMadnessResolved')) events.push({ type: 'sanity.bout', ...target, ...boutOf(load) })
      // Who has no Sanity left gets a card that is over without a bout
      if (load.boutOfMadnessResolved === true && isNew('boutOfMadnessOver')) events.push({ type: 'sanity.bout_end', ...target })
      return events
    }
  }
}

/** Where each one is on the route of the chase, by the index of the location. */
function readChase(system) {
  const places = new Map()
  const route = system.locations?.list ?? []
  route.forEach(({ participants }, index) => participants?.forEach((id) => places.set(id, index)))
  const placesOf = (isChaser) => (system.participants ?? [])
    .filter(({ uuid, chaser }) => (chaser === true) === isChaser && places.has(uuid)).map(({ uuid }) => places.get(uuid))
  const [chasers, preys] = [placesOf(true), placesOf(false)]
  if (chasers.length === 0 || preys.length === 0) return null
  return {
    gap: Math.min(...chasers.flatMap((chaser) => preys.map((prey) => Math.abs(prey - chaser)))),
    hasEscaped: system.includeEscaped === true && preys.every((prey) => prey === route.length - 1)
  }
}

const distanceOf = (gap) => Math.min(5, Math.max(1, gap))

/** The chase of version 9 is an item of the world. Tenebrisona has one chase, so only the last that started counts. */
export function createChaseTracker(findActor) {
  const isFirst = createMemory()
  let current = null
  const roleOf = ({ participants = [] }) => {
    const ours = participants.filter(({ docUuid }) => findActor(docUuid)?.hasPlayerOwner === true || investigatorOf(findActor(docUuid)) !== null)
    return ours.length > 0 && ours.every(({ chaser }) => chaser === true) ? 'pursue' : 'flee'
  }
  const end = () => {
    const { place } = current
    current = null
    return [{ type: 'chase.end', outcome: place?.gap === 0 ? 'caught' : place?.hasEscaped ? 'escaped' : 'aborted', auto: true }]
  }
  const isChase = (item) => item?.type === 'chase' && !item.parent && !item.pack
  return {
    /** A chase that was already going on is followed from here, without starting its music again. */
    seed(items) {
      const item = [...items].find((item) => isChase(item) && item.system?.started === true)
      current = item ? { id: item.id, place: readChase(item.system) } : null
    },
    /** `changed` is left out for an item that was just made. */
    observe(item, changed = item) {
      if (!isChase(item)) return []
      const { system } = item
      const place = readChase(system)
      if (system.started !== true) {
        if (current?.id !== item.id) return []
        // The system takes everybody out of the route in the same update that ends the chase
        current.place = place ?? current.place
        return end()
      }
      if (current?.id !== item.id) {
        // An old chase that nobody ended may change for another reason
        if (valueAt(changed, 'system.started') !== true) return []
        current = { id: item.id, place }
        const distance = place && { distance: distanceOf(place.gap) }
        return [{ type: 'chase.start', role: roleOf(system), style: system.vehicle === true ? 'vehicle' : 'foot', ...distance, auto: true }]
      }
      const before = current.place
      current.place = place ?? before
      const isSame = !place || (before && distanceOf(before.gap) === distanceOf(place.gap))
      return isSame ? [] : [{ type: 'chase.distance', distance: distanceOf(place.gap), auto: true }]
    },
    remove(item) {
      return current !== null && current.id === item?.id ? end() : []
    },
    /** The card of a barrier or a hazard: its first roll, or the damage that breaks it. Luck may still turn a failure. */
    observeCard(message, changed) {
      const load = message?.flags?.CoC7?.load
      if (load?.as !== 'CoC7ChatChaseObstacle') return []
      const has = (key) => valueAt(changed, `flags.CoC7.load.${key}`) !== undefined
      let passed = null
      if (has('obstacleDamageRolled') && load.obstacleDamageRolled === true) passed = load.obstacleDestroyed === true
      else if (has('dicePool.rolledDice') && rolledOf(load.dicePool).length > 0) passed = hasPassed(load.dicePool)
      else if (has('dicePool.luckSpent') && hasPassed(load.dicePool) === true) passed = true
      if (passed === null || !isFirst(`${message.id}:${passed}`)) return []
      // The system already moves who is in the chase
      return [{ type: 'chase.obstacle', result: passed ? 'cleared' : 'failed', movesDistance: false, auto: true }]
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
export function hasPassed(pool) {
  if (typeof pool?.setSuccess === 'boolean') return pool.setSuccess
  const roll = rolledOf(pool).at(-1)
  const difficulty = Number(pool?.difficulty)
  // Below 1 the Keeper did not choose a difficulty
  if (!roll || !(difficulty >= 1)) return null
  const threshold = Number(pool.threshold ?? NaN) + Number(pool.flatThresholdModifier ?? 0)
  const total = totalOf(pool, roll)
  if (!Number.isFinite(threshold) || !Number.isFinite(total)) return null
  const limit = { 1: threshold, 2: Math.floor(threshold / 2), 3: Math.floor(threshold / 5), 4: 1 }[difficulty]
  // 9 is the difficulty that nobody passes
  if (limit === undefined) return false
  if (total === 1) return true
  return total <= limit && total < (limit < 50 ? 96 : 100)
}

/** The Keeper decides a blind roll with two buttons. */
const forcedOf = ({ isForced, isForcedSuccess, isForcedFailure }) =>
  isForced !== true ? null : isForcedSuccess === true ? true : isForcedFailure === true ? false : null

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
  return { key: 'check', passed: forcedOf(load) ?? hasPassed(load.dicePool) }
}

/** Version 8 on, opposed and combined cards: one pool for each actor, and in the combined ones several checks for it. */
function pushOfGroup(load, changed) {
  const changes = valueAt(changed, 'flags.CoC7.load.actorRolls') ?? {}
  const [key, roll] = Object.entries(load.actorRolls ?? {})
    .find(([key, { dicePool }]) => changes[key]?.dicePool?.rolledDice !== undefined && rolledOf(dicePool).length >= 2) ?? []
  if (!roll) return null
  if (load.as === 'CoC7ChatOpposedMessage') return { key, passed: hasPassed(roll.dicePool) }
  const checks = (roll.rolls ?? []).map(({ difficulty, flatDiceModifier, flatThresholdModifier, poolModifier, threshold }) =>
    hasPassed({ ...roll.dicePool, difficulty, flatDiceModifier, flatThresholdModifier, currentPoolModifier: poolModifier, threshold }))
  return { key, passed: joined(checks, load.combinedType) }
}

/** Before version 8, opposed and combined cards: each roll says that it was pushed, and how it ended. */
function pushOfOldGroup(group, changed) {
  const changes = valueAt(changed, 'flags.CoC7.group-message.rollStatuses') ?? {}
  // Luck spent later changes the same roll, and is not another push
  const which = Object.keys(changes).find((key) => changes[key]?.completed?.pushing === true)
  if (which === undefined) return null
  const passOf = ({ isSuccess, isFailure } = {}) => (isSuccess === true ? true : isFailure === true ? false : null)
  // The result of a combined card is of all its checks together
  return { key: which, passed: passOf(group.type === 'combined' ? group : group.rollStatuses?.[which]?.completed) }
}

/** When this update of a chat message is a pushed roll, which one and whether it passed. Otherwise, null. */
function pushOf(message, changed) {
  const flags = message?.flags?.CoC7
  switch (flags?.load?.as) {
    case 'CoC7Check':
    // Version 9.2 does not offer the push here yet, but its dice are the same
    case 'CoC7ChatChaseObstacle':
      return pushOfCheck(flags.load, changed)
    case 'CoC7ChatOpposedMessage':
    case 'CoC7ChatCombinedMessage':
      return pushOfGroup(flags.load, changed)
  }
  return flags?.['group-message'] ? pushOfOldGroup(flags['group-message'], changed) : null
}

/** What the attributes of an old card say, without building its page. */
const dataOf = (content, name) => new RegExp(`\\bdata-${name}="([^"]*)"`).exec(content)?.[1]

/** Before version 8, one person: a pushed roll is a message of its own. */
function pushOfNew(message) {
  const flags = message?.flags?.CoC7
  if (!flags || flags.load) return null
  const result = message.rolls?.[0]?.options?.coc7Result
  if (result?.pushed === true) return { key: 'new', passed: result.difficultySet === false ? null : result.passed }
  const content = String(message.content ?? '')
  if (dataOf(content, 'pushing') !== 'true') return null
  const [level, difficulty] = [dataOf(content, 'success-level'), dataOf(content, 'difficulty')].map((value) => (value ? Number(value) : NaN))
  return { key: 'new', passed: Number.isFinite(level) && difficulty >= 1 ? level >= difficulty : null }
}

/**
 * The pushed rolls of CoC7. `observe` gives `{ result }`: 'success', 'fail', or null when the card does not tell. It gives
 * null when the message is not a pushed roll, or when that roll was already told: later the card changes for other reasons.
 */
export function createPushTracker() {
  const isFirst = createMemory()
  return {
    /** `changed` is left out for a message that was just made. */
    observe(message, changed) {
      const push = changed ? pushOf(message, changed) : pushOfNew(message)
      return push && isFirst(`${message.id}:${push.key}`) ? answerOf(push.passed) : null
    }
  }
}

/** The state of an app before version 0.6 has only part of this. What it does not tell is empty, and the panel still opens. */
export const completeState = (state) => (state.investigation ? state : {
  investigation: { id: null, title: 'Tenebrisona' }, isLive: false, isPaused: false, playlists: [], loops: [], effects: [],
  submix: { dialogueMode: false, musicMuted: false, ambienceMuted: false, sfxMuted: false }, ...state
})

/**
 * Each character of the world, for the Keeper to say who is who: first the ones that take part. `choice` is what the
 * button does with this one when nobody chooses: `link:` with the id of an investigator, `new`, or nothing.
 */
export function pairsOf({ actors, users, tokens, state, isReady }) {
  const players = [...users].filter((user) => !user.isGM)
  const people = state?.investigators ?? []
  const pairs = [...actors].filter((actor) => isCharacter(actor) && nameOf(actor) !== '').map((actor) => {
    const isIn = isInvestigator(actor)
    const linked = people.find(({ externalId }) => externalId === actor.uuid)
    const namesakes = people.filter(({ externalId, characterName }) => externalId === null && isSameName(characterName, actor.name))
    const person = linked ?? (namesakes.length === 1 ? namesakes[0] : undefined)
    const sanity = readSanity(actor)
    // Tenebrisona makes nobody without a Sanity, nor a second one with the same name
    const canBeNew = !linked && sanity !== null && !people.some(({ characterName }) => isSameName(characterName, actor.name))
    return {
      id: actor.uuid,
      name: nameOf(actor),
      sanity,
      isIn,
      link: !state ? 'unknown' : !isIn ? 'out' : linked ? 'linked' : 'stranger',
      choice: !isIn ? '' : person ? `link:${person.id}` : canBeNew ? 'new' : '',
      canBeNew,
      hasOwner: actor.hasPlayerOwner === true,
      hasLooseToken: isIn && [...(tokens ?? [])].some(({ actorId, actorLink }) => actorId === actor.id && actorLink === false),
      players: players.filter((user) => user.active && actor.testUserPermission?.(user, 'OWNER')).map(({ id, name }) => ({ name, isReady: isReady(id) }))
    }
  })
  return pairs.sort((a, b) => Number(b.isIn) - Number(a.isIn) || a.name.localeCompare(b.name))
}

/** The ones whose copy on a map has another Sanity: the sheet does not know what they lost, and must not undo it. */
export function divergentOf(scenes, actors) {
  const copies = unlinkedInvestigators(scenes, actors)
  return [...actors].filter((actor) => copies.some((copy) => investigatorOf(copy)?.uuid === actor.uuid && readSanity(copy) !== readSanity(actor)))
}

/**
 * The party again, when it changed: the events of the sheet already told the day and the insanities of who is linked.
 * CoC7 keeps the mark of a loss whose INT roll failed, and telling it again would bring an insanity that did not happen.
 */
export const rosterOf = (party, state) => ({
  ...party, members: party.members.map((member) => !state?.investigators.some(({ externalId }) => externalId === member.externalId) ? member : Object.fromEntries(Object.entries(member).filter(([key]) => !['dayLoss', 'isTemporary', 'isIndefinite'].includes(key))))
})

/** What a map asks for when it is activated, from its flags of this module. */
export function sceneEventsOf(flags) {
  const name = String(flags?.sceneName ?? '').trim().slice(0, MAX_NAME)
  const level = Number(flags?.mythosLevel)
  return [
    ...([1, 2, 3].includes(level) ? [{ type: 'mythos.level', level }] : []),
    ...(name ? [{ type: 'scene.play', nameOrId: name }] : [])
  ]
}

/** `@Tenebrisona[scene:O Porão]{Descer ao porão}` */
export const cuePattern = () => /@Tenebrisona\[([^\]\n]{1,250})\](?:\{([^}\n]{1,200})\})?/gi

/** The cues that say the name of something of the stage, which Tenebrisona only knows by its id. */
const NAMED = { effect: 'effect.fire', playlist: 'playlist.toggle', loop: 'loop.toggle' }
const LISTS = { 'effect.fire': 'effects', 'playlist.toggle': 'playlists', 'loop.toggle': 'loops' }

const labelOf = (item) => item.name ?? item.title

export const isSameName = (a, b) => plain(a) === plain(b)

/** By its name, or by its id when nothing has that name. */
export function findNamed(items, key) {
  const wanted = plain(key)
  if (wanted === '') return undefined
  return (items ?? []).find((item) => plain(labelOf(item)) === wanted) ?? (items ?? []).find(({ id }) => String(id) === wanted)
}

/** How many scenes Tenebrisona tells at most. */
const MAX_STAGE_ITEMS = 200

/** The event that Tenebrisona takes, or null when the session does not have what the cue names. */
export function resolveCue(event, state) {
  if (event.type === 'scene.play') {
    const scene = typeof event.nameOrId === 'string' ? findNamed(state?.scenes, event.nameOrId) : undefined
    // A longer list came cut, and the scene may be in the rest
    if (!scene) return typeof event.nameOrId === 'string' && state && state.scenes.length < MAX_STAGE_ITEMS ? null : event
    return plain(scene.name) !== plain(event.nameOrId) ? { ...event, nameOrId: scene.id } : event
  }
  if (!Object.hasOwn(LISTS, event.type) || event.name === undefined) return event
  const found = findNamed(state?.[LISTS[event.type]], event.name)
  return found ? { type: event.type, id: found.id } : null
}

/** What to write between the brackets for one of these items: its name, unless that would not lead back to it. */
export function cueOf(kind, item, items) {
  const name = String(labelOf(item)).trim()
  const isSafe = name !== '' && name.length <= MAX_NAME && !/[\]\n\r]/.test(name) && findNamed(items, name)?.id === item.id
  return `${kind}:${isSafe ? name : item.id}`
}

/** A cue as a journal has it. */
export const cueText = (cue, label) => `@Tenebrisona[${cue}]${label ? `{${String(label).replace(/[}\n\r]+/g, ' ').trim().slice(0, MAX_LABEL)}}` : ''}`

/** What a private sound may be: a bout, or any sound of the stage. */
export const whisperOf = (target, { bout, assetId }) => ({
  type: 'whisper.cue', ...target, ...(assetId === undefined ? { kind: 'bout', ...(bout && { bout }) } : { kind: 'asset', assetId })
})

/**
 * What the trigger of a region does, for the investigator whose token set it off. Null when the session does not have
 * what it names, and empty when there is nobody to whisper to.
 */
export function triggerEvents({ action, scene, mythosLevel, effect, whisper, bout, active }, investigator, state) {
  switch (action) {
    case 'scene': {
      const events = sceneEventsOf({ sceneName: scene, mythosLevel }).map((event) => resolveCue(event, state))
      return events.length > 0 && !events.includes(null) ? events : null
    }
    case 'effect': {
      const event = resolveCue({ type: 'effect.fire', name: effect }, state)
      return event && [event]
    }
    case 'whisper': {
      if (!investigator) return []
      if (!whisper) return [whisperOf(targetOf(investigator), { bout: bout || undefined })]
      const sound = findNamed([...(state?.effects ?? []), ...(state?.loops ?? [])], whisper)
      return sound ? [whisperOf(targetOf(investigator), { assetId: sound.id })] : null
    }
    case 'vacuum':
      return [{ type: 'mythos.vacuum', active: active === true }]
    case 'dialogue':
      return [{ type: 'submix.dialogue', active: active === true }]
    default:
      return null
  }
}

const CHASE_PLACES = ['foot', 'vehicle', 'underground', 'cosmic']
const CHASE_ENDS = ['escaped', 'caught', 'aborted']

/** What is between the brackets of a cue as an event, or null when it says nothing that Tenebrisona knows. */
export function parseCue(text) {
  const [, action, value] = /^\s*(\w+)\s*(?::\s*(.*?)\s*)?$/s.exec(String(text ?? '')) ?? []
  const words = plain(value).split(/\s*:\s*/)
  switch (action?.toLowerCase()) {
    // The name of a scene may have colons
    case 'scene':
      return value ? { type: 'scene.play', nameOrId: value.slice(0, MAX_NAME) } : null
    case 'mythos':
      return /^[123]$/.test(value ?? '') ? { type: 'mythos.level', level: Number(value) } : null
    case 'vacuum':
      return ['on', 'off'].includes(words[0]) && words.length === 1 ? { type: 'mythos.vacuum', active: words[0] === 'on' } : null
    case 'dialogue':
      return ['on', 'off'].includes(words[0]) && words.length === 1 ? { type: 'submix.dialogue', active: words[0] === 'on' } : null
    case 'effect':
    case 'playlist':
    case 'loop':
      return value ? { type: NAMED[action.toLowerCase()], name: value.slice(0, MAX_NAME) } : null
    case 'sting':
      return value ? null : { type: 'scene.sting' }
    case 'chase': {
      const [first, second] = words
      if (words.length > 2) return null
      if (first === 'end') {
        return second === undefined ? { type: 'chase.end', outcome: 'aborted' } : CHASE_ENDS.includes(second) ? { type: 'chase.end', outcome: second } : null
      }
      if (!CHASE_PLACES.includes(first) || (second !== undefined && !/^[1-5]$/.test(second))) return null
      return { type: 'chase.start', style: first, ...(second && { distance: Number(second) }) }
    }
    case 'stop':
      return value ? null : { type: 'audio.stop_all' }
    default:
      return null
  }
}

/** What to write on the button of a cue without a label. */
export const cueLabel = (text) => String(text).trim().slice(0, MAX_LABEL)

/** Only one Keeper speaks, even with several connected. */
export function isSpeaker(user, users) {
  if (!user?.isGM) return false
  if (users.activeGM !== undefined) return users.activeGM === user || users.activeGM?.id === user.id
  const [first] = [...users].filter(({ isGM, active }) => isGM && active).sort((a, b) => (a.id < b.id ? -1 : 1))
  return first?.id === user.id
}
