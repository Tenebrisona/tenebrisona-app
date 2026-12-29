import { createConnection } from './connection.mjs'
import { listenToCues, registerCues } from './cues.mjs'
import { createConfigWindow } from './config-app.mjs'
import { onHotbarDrop } from './hotbar.mjs'
import { addHudButton, createHud, markHudButton } from './hud.mjs'
import { registerKeys } from './keybindings.mjs'
import {
  MODULE_ID, createChaseTracker, createCombatTracker, createConditionTracker, createPushTracker, createReceipts, createSanCheckTracker, createSanityTracker,
  completeState, investigatorOf, INVESTIGATOR_FLAG, isInvestigator, isMythosSkill, isSameName, isSpeaker, divergentOf, pairsOf, parseCue, partyOf, resolveCue, rosterOf, resolveTarget, syncOf, targetOf, unlinkedInvestigators, whisperOf
} from './logic.mjs'
import { addDropPlugin, addMenu } from './prosemirror.mjs'
import { registerTrigger } from './regions.mjs'
import { addSceneFields, followScene } from './scenes.mjs'
import { createSheetParts } from './sheets.mjs'
import { createPlaylistPlate } from './sidebar.mjs'
import { createWhisperListener, createWhisperRelay } from './whispers.mjs'

/** Between the pushed roll and its result, so that the tension is heard. */
const PUSH_SUSPENSE_MS = 2500
/** For how long the result waits for the dice of Dice So Nice, which may never fall in this browser. */
const DICE_MS = 8500
/** The system marks the condition before the card tells which bout it was. */
const BOUT_CARD_MS = 1500
const CHANNEL = `module.${MODULE_ID}`
const QUERY = `${MODULE_ID}.whisper`
/** A piece of a file on a slow connection. */
const QUERY_MS = 30_000

const sanity = createSanityTracker()
const conditions = createConditionTracker()
const combats = createCombatTracker()
const pushes = createPushTracker()
/** An actor, also by one of its tokens. */
function findActor(uuid) {
  try {
    const found = uuid ? fromUuidSync(uuid) : null
    return found?.actor ?? found
  } catch {
    return null
  }
}
const sanChecks = createSanCheckTracker(findActor)
const chases = createChaseTracker(findActor)
let connection = null
let state = null
/** The version of the app and what it may open, or null. An app from before version 0.5 does not tell. */
let lobby = null
/** Why there is no connection, or 'connected'. The names are the ones of `Diagnosis` in the languages. */
let status = 'disabled'
let restartTimer
/** Only in the browser of the Keeper that speaks. */
let relay = null
/** Only in the browser of a player. */
let listener = null

const setting = (key) => game.settings.get(MODULE_ID, key)
const text = (key, data = {}) =>
  Object.entries(data).reduce((words, [name, value]) => words.replaceAll(`{${name}}`, value), game.i18n.localize(`TENEBRISONA.${key}`))
const readState = () => state
const isConnected = () => connection?.isConnected === true
/** In one word, for the signs outside the panel. */
const summaryOf = () => (state ? 'live' : isConnected() ? 'waiting' : 'off')

/** An automatic event: a failure is not the problem of who is playing. Resolves to whether Tenebrisona took it. */
async function report(event) {
  if (!event || !isConnected() || state === null) return false
  try {
    await connection.send(event)
    return true
  } catch (error) {
    console.warn(error.message)
    return false
  }
}

/** What the Keeper asked for by hand: they must know when it failed. Resolves to whether it was done. */
async function perform(event) {
  try {
    await send(event)
    return true
  } catch (error) {
    console.warn(error.message)
    ui.notifications.warn(text('Hud.failed'))
    return false
  }
}

/** A cue may name something that the open session does not have. */
function performCue(cue) {
  const event = state ? resolveCue(cue, state) : cue
  if (event) return perform(event)
  ui.notifications.warn(text('Cue.unknown', { name: cue.name ?? cue.nameOrId }))
  return Promise.resolve(false)
}

const receipts = createReceipts()
let configWindow = null
const openCast = () => configWindow?.open()
const context = { openCast, text, perform, readState, isConnected, findActor, receipts }
/** Null also for an app that has no list yet. */
const readLobby = () => (lobby?.isKnown ? lobby : null)
const hud = createHud({ ...context, readLobby })
const plate = createPlaylistPlate({ ...context, readSummary: summaryOf, open: hud.open })
const sheets = createSheetParts(context)

function refreshAll() {
  hud.refresh()
  plate.refresh()
  sheets.refresh()
  configWindow?.refresh()
  markHudButton(text, summaryOf())
}

function setStatus(next) {
  status = next
  refreshAll()
}

/** Since 2025 a page of the internet needs a permission to reach this computer. The browser may know that it was refused. */
async function isAccessDenied() {
  for (const name of ['local-network-access', 'loopback-network']) {
    try {
      if ((await navigator.permissions.query({ name })).state === 'denied') return true
    } catch {
      // This browser does not have it
    }
  }
  return false
}

/**
 * To one user. From version 13 on, `query` goes only to who it is for. Before it, `recipients` asks the same of the
 * server; if a server does not know it, everybody receives a sound without a name, and only who it is for plays it.
 */
function deliver(user, message) {
  const packet = { ...message, to: user.id, from: game.user.id }
  if (typeof user.query === 'function' && game.user.hasPermission?.('QUERY_USER') !== false) {
    return user.query(QUERY, packet, { timeout: QUERY_MS }).catch((error) => console.warn(error.message))
  }
  game.socket.emit(CHANNEL, packet, { recipients: [user.id] })
}

function takePacket(packet, senderId) {
  // A page that is still loading has no user
  if (!game.user || packet?.to !== game.user.id) return
  const sender = game.users.get(typeof senderId === 'string' ? senderId : packet.from)
  if (!sender) return
  if (game.user.isGM) relay?.hear(sender.id, packet)
  else if (sender.isGM) listener?.receive(packet)
}

/** From version 14 on, Foundry tells who asks: nobody may speak for another. Before it, the packet is all there is. */
function takeQuery(packet, { user } = {}) {
  if (user && packet?.from !== user.id) return
  takePacket(packet, user?.id)
}

const others = (isKeeper) => [...game.users].filter((user) => user.active && user.isGM === isKeeper && user.id !== game.user.id)

function start() {
  // Closing on purpose tells nobody
  relay?.stopAll()
  connection?.close()
  connection = null
  relay = null
  state = null
  lobby = null
  const { user, users, system, version } = game
  const moduleVersion = game.modules.get(MODULE_ID)?.version
  const obstacle = !setting('enabled') ? 'disabled' : !setting('token') ? 'noToken' : !isSpeaker(user, users) ? 'notSpeaker' : null
  setStatus(obstacle ?? 'connecting')
  if (obstacle) return
  const current = createConnection({
    onWhisper: (message) => relay?.receive(message),
    onLobby: (message) => {
      lobby = { ...message.lobby, appVersion: message.appVersion, isKnown: message.lobby !== null }
      refreshAll()
    },
    port: setting('port'),
    token: setting('token').trim(),
    client: `Foundry VTT ${version ?? ''} (${[system?.id ?? '?', system?.version].filter(Boolean).join(' ')})${moduleVersion ? ` · v${moduleVersion}` : ''}`,
    moduleVersion,
    onState: (next) => {
      const hadSession = state !== null
      state = next && completeState(next)
      if (!hadSession && next !== null) {
        void report(partyOf(game.actors, game.users))
        // It may have ended while Tenebrisona was not listening. Without a combat before it, this changes nothing
        if (setting('autoCombat') && ![...game.combats].some(({ started }) => started)) void report({ type: 'combat.end' })
        if (setting('autoPause') && game.paused) void report({ type: 'session.pause', paused: true })
      }
      refreshAll()
      Hooks.callAll('tenebrisona.state', state)
    },
    onStatus: (next) => {
      if (next === 'connected') relay?.restart()
      else {
        state = null
        lobby = null
        relay?.stopAll()
      }
      // An http address other than localhost: the browser refuses without asking
      const reason = next === 'disconnected' && globalThis.isSecureContext === false ? 'insecure' : next
      setStatus(reason)
      ui.notifications[{ connected: 'info', unauthorized: 'error' }[next] ?? 'warn'](text(`Status.${reason}`))
      if (reason === 'disconnected') void isAccessDenied().then((isDenied) => { if (isDenied && connection === current && status === reason) setStatus('denied') })
    }
  })
  connection = current
  relay = createWhisperRelay({
    readActors: () => [...game.actors].filter(isInvestigator),
    readUsers: () => game.users,
    tell: (message) => {
      if (current.isConnected) current.send(message).catch((error) => console.warn(error.message))
    },
    deliver,
    load: current.load,
    onChange: refreshAll
  })
  for (const player of others(false)) deliver(player, { type: 'hello' })
}

/** The browser only lets a page make a sound after the first touch. */
function listenToWhispers() {
  let context = null
  let volume = null
  let modules = null
  const setVolume = (value) => volume?.gain.setTargetAtTime(value ** 2, context.currentTime, 0.02)
  const answer = (message) => others(true).forEach((keeper) => deliver(keeper, message))
  listener = createWhisperListener({
    owns: (externalId) => [...game.actors].find(({ uuid }) => uuid === externalId)?.testUserPermission(game.user, 'OWNER') === true,
    answer,
    createPlayer: (options) => modules.createWhisperPlayer(context, volume, modules, options)
  })
  const unlock = async () => {
    if (context) return void context.resume().catch(() => {})
    context = new AudioContext()
    volume = context.createGain()
    volume.gain.value = setting('whisperVolume') ** 2
    volume.connect(context.destination)
    modules = await import('./player.mjs')
    const update = () => {
      if (context.state === 'running') listener.start()
      else if (listener.isReady) answer({ type: 'suspended' })
    }
    context.addEventListener('statechange', update)
    await context.resume().catch(() => {})
    update()
  }
  for (const type of ['pointerdown', 'keydown']) globalThis.addEventListener(type, () => void unlock(), { capture: true, passive: true })
  if (globalThis.navigator?.userActivation?.hasBeenActive) void unlock()
  return setVolume
}

/** Saving the settings changes several of them at once. */
function restartSoon() {
  clearTimeout(restartTimer)
  restartTimer = setTimeout(start, 200)
}

let setWhisperVolume

function registerSettings() {
  const add = (key, type, value, options = {}) => game.settings.register(MODULE_ID, key, {
    name: `TENEBRISONA.Settings.${key}.name`,
    hint: `TENEBRISONA.Settings.${key}.hint`,
    // Kept in this browser: the token never goes to the server, nor to the players
    scope: 'client',
    // They are in the window of the menu, which is only for the Keeper
    config: false,
    type,
    default: value,
    ...options
  })
  add('enabled', Boolean, false, { onChange: restartSoon })
  game.settings.registerMenu(MODULE_ID, 'config', {
    name: 'TENEBRISONA.Config.title', label: 'TENEBRISONA.Config.open', hint: 'TENEBRISONA.Config.hint', icon: 'fa-solid fa-masks-theater',
    type: configWindow.getClass(), restricted: true
  })
  add('port', Number, 6768, { onChange: restartSoon })
  add('token', String, '', { onChange: restartSoon })
  add('autoSanity', Boolean, true)
  add('autoCombat', Boolean, true)
  add('autoPush', Boolean, true)
  add('autoChase', Boolean, true)
  add('autoPause', Boolean, false)
  add('whisperVolume', Number, 0.6, {
    config: true, range: { min: 0, max: 1, step: 0.05 }, onChange: (value) => setWhisperVolume?.(value)
  })
}

/**
 * Who is new comes in, the pairs get the day and the insanities, and the Sanity is the one of the sheet. `choices` has
 * what the Keeper changed, by the uuid of the actor, as `choice` of `pairsOf`. Resolves to whether all of it was sent.
 */
async function importParty(choices = new Map()) {
  if (state === null) {
    ui.notifications.warn(text('Config.needsSession'))
    return false
  }
  const chosen = [...choices].map(([uuid, choice]) => ({ actor: [...game.actors].find((actor) => actor.uuid === uuid), choice })).filter(({ actor }) => actor)
  for (const { actor, choice } of chosen) {
    if (isInvestigator(actor) !== (choice !== '')) await actor.setFlag(MODULE_ID, INVESTIGATOR_FLAG, choice !== '')
  }
  const party = partyOf(game.actors, game.users)
  if (party.members.length === 0) {
    ui.notifications.warn(text('Config.nobodyChosen'))
    return false
  }
  const people = state?.investigators ?? []
  if (!(await perform(party))) return false
  const linked = new Map()
  for (const { actor, choice } of chosen) {
    if (!choice.startsWith('link:')) continue
    const id = Number(choice.slice('link:'.length))
    linked.set(actor.uuid, people.find((person) => person.id === id))
    if (!(await perform({ type: 'investigator.link', id, ...targetOf(actor) }))) return false
  }
  const divergent = divergentOf(game.scenes ?? [], game.actors)
  const empty = []
  for (const actor of [...game.actors].filter(isInvestigator)) {
    const event = syncOf(actor)
    // Who was paired by the name just now has no actor in the state that arrived before
    const person = linked.get(actor.uuid) ?? people.find(({ externalId }) => externalId === actor.uuid) ??
      people.find(({ externalId, characterName }) => externalId === null && isSameName(characterName, actor.name))
    if (event.sanity === undefined) empty.push(actor)
    else if (person && !divergent.includes(actor) && event.sanity !== person.sanity && !(await perform(event))) return false
  }
  if (!(await perform({ type: 'party.import_strangers' }))) return false
  const namesOf = (actors) => ({ names: actors.map(({ name }) => name).join(', ') })
  ui.notifications.info(text('Config.imported', { count: party.members.length }))
  if (divergent.length > 0) ui.notifications.warn(text('Config.divergent', namesOf(divergent)))
  if (empty.length > 0) ui.notifications.warn(text('Config.emptySheet', namesOf(empty)))
  return true
}

const send = (event) => connection ? connection.send(event) : Promise.reject(new Error('Tenebrisona: not_connected'))
const about = (type) => (target, extra) => send({ type, ...resolveTarget(target), ...extra })

const api = {
  loseSanity: (target, points) => about('sanity.loss')(target, { points }),
  gainSanity: (target, points) => about('sanity.gain')(target, { points }),
  intCheck: (target, passed) => about('sanity.int_check')(target, { passed }),
  /** `kind` and `rounds` are optional: Tenebrisona rolls what is missing. */
  bout: (target, { kind, rounds } = {}) => about('sanity.bout')(target, { kind, rounds }),
  endBout: (target) => about('sanity.bout_end')(target),
  startPush: () => send({ type: 'roll.push_start' }),
  endPush: (result = null) => send({ type: 'roll.push_end', result }),
  setMythosLevel: (level) => send({ type: 'mythos.level', level }),
  setVacuum: (active) => send({ type: 'mythos.vacuum', active }),
  chase: {
    /** All optional: what is missing stays as the Keeper chose it in Tenebrisona. */
    start: ({ role, style, distance } = {}) => send({ type: 'chase.start', role, style, distance }),
    setDistance: (distance) => send({ type: 'chase.distance', distance }),
    moveDistance: (delta) => send({ type: 'chase.distance', delta }),
    obstacle: (result, { movesDistance } = {}) => send({ type: 'chase.obstacle', result, movesDistance }),
    end: (outcome) => send({ type: 'chase.end', outcome })
  },
  playScene: (nameOrId) => send({ type: 'scene.play', nameOrId }),
  stopScene: () => send({ type: 'scene.stop' }),
  sting: (assetId) => send({ type: 'scene.sting', assetId }),
  setDialogue: (active) => send({ type: 'submix.dialogue', active }),
  setMuted: (channel, muted) => send({ type: 'submix.mute', channel, muted }),
  setVolume: (channel, volume) => send({ type: 'submix.volume', channel, volume }),
  /** Only the player hears it. Without a bout or a sound, it is the bout of now. */
  whisper: (target, { bout, assetId } = {}) => send(whisperOf(resolveTarget(target), { bout, assetId })),
  openInvestigation: (id) => send({ type: 'investigation.open', id }),
  /** `choices` says who is who, by the uuid of the actor: `link:` with the id of an investigator, `new`, or '' for nobody. */
  importParty: (choices = {}) => importParty(new Map(Object.entries(choices))),
  /** What a cue of a journal says, such as "effect:Grito". The macros of the hotbar use it. */
  cue: (words) => {
    const event = parseCue(words)
    return event ? performCue(event) : Promise.reject(new TypeError(`Tenebrisona: unknown cue "${words}"`))
  },
  stopAll: () => send({ type: 'audio.stop_all' }),
  setPaused: (paused) => send({ type: 'session.pause', paused }),
  openPanel: () => (game.user.isGM ? hud.open() : undefined),
  /** Any event of the bridge. */
  send,
  /** The session as Tenebrisona last told it, or null. */
  get state() { return state },
  /** What Tenebrisona may open, also without a session, or null. */
  get lobby() { return readLobby() }
}

function listen() {
  // Another Keeper came or left: who speaks may have changed
  Hooks.on('userConnected', (user, isOnline) => setTimeout(() => {
    if (isSpeaker(game.user, game.users) !== (connection !== null)) start()
    // Who lost the network for a moment did not load the page again, and would not say that it hears
    else if (isOnline && relay && user?.isGM === false) deliver(user, { type: 'hello' })
    relay?.refresh()
    refreshAll()
  }, 500))

  /** The trackers follow everything; the setting only decides what is told. */
  const reportIf = (key, events) => { if (setting(key)) events.forEach((event) => void report(event)) }
  /** By actor, the condition that waits for the card of its bout. */
  const waitingBouts = new Map()
  const told = new Set()

  /** The sheet of an investigator changed, or the copy that a token without a link has. */
  const tellMind = (events) => {
    if (!setting('autoSanity')) return
    for (const event of events) {
      if (event.type === 'sanity.temporary_start') {
        clearTimeout(waitingBouts.get(event.externalId))
        waitingBouts.set(event.externalId, setTimeout(() => {
          waitingBouts.delete(event.externalId)
          void report(event)
        }, BOUT_CARD_MS))
        continue
      }
      if (event.type === 'sanity.temporary_end' || event.type === 'sanity.bout_end') forgetBout(event.externalId)
      void report(event).then((isTaken) => {
        if (isTaken && event.type === 'sanity.loss' && receipts.loss(event.externalId)) sheets.refresh()
      })
    }
  }
  const forgetBout = (externalId) => {
    clearTimeout(waitingBouts.get(externalId))
    waitingBouts.delete(externalId)
  }

  const tellCard = (message, changed) => {
    const load = message.flags?.CoC7?.load
    const isLoss = load?.as === 'CoC7SanCheckCard' && load.sanLossApplied === true && Number(load.sanLossFinal) > 0
    const who = isLoss && (changed ?? message).flags?.CoC7?.load?.sanLossApplied === true ? investigatorOf(findActor(load.actorUuid)) : null
    if (who && receipts.card(message.id, who.uuid)) sheets.refresh()
    for (const event of sanChecks.observe(message, changed)) {
      if (event.type === 'sanity.bout') forgetBout(event.externalId)
      if (!setting('autoSanity')) continue
      void report(event).then((isTaken) => {
        if (!isTaken || event.type !== 'sanity.bout') return
        receipts.bout(message.id)
        sheets.refresh()
      })
    }
  }

  Hooks.on('createActor', (actor) => {
    sanity.observe(actor)
    conditions.observe(actor)
    if (isInvestigator(actor)) void report(rosterOf(partyOf(game.actors, game.users), state))
    relay?.refresh()
    configWindow?.refresh()
  })
  Hooks.on('deleteActor', () => {
    relay?.refresh()
    configWindow?.refresh()
  })
  const seeCopy = (token) => {
    if (token.actorLink !== false || !token.actor) return
    sanity.see(token.actor)
    conditions.see(token.actor)
  }
  Hooks.on('createToken', seeCopy)
  Hooks.on('updateToken', (token, changed) => { if (changed?.actorLink === false) seeCopy(token) })
  Hooks.on('createScene', (scene) => [...(scene.tokens ?? [])].forEach(seeCopy))
  for (const name of ['createToken', 'updateToken', 'deleteToken', 'canvasReady']) Hooks.on(name, () => configWindow?.refresh())
  Hooks.on('updateActor', (actor, changed) => {
    // Who comes back to life may gain points in the same update, and Tenebrisona gives none to the dead
    const statuses = conditions.observe(actor)
    const isBack = ({ isDead }) => isDead === false
    tellMind([...statuses.filter(isBack), ...sanity.observe(actor, changed), ...statuses.filter((event) => !isBack(event))])
    // The copy of a character whose sheet was deleted: its losses have nowhere to go, and the Keeper must know
    if (actor.isToken && actor.type === 'character' && actor.hasPlayerOwner === true && !investigatorOf(actor) && !told.has(actor.uuid)) {
      told.add(actor.uuid)
      if (state !== null) ui.notifications.warn(text('Status.looseToken', { name: actor.name }))
    }
    if (actor.isToken) return
    if (changed.name !== undefined || changed.ownership !== undefined || changed.flags?.[MODULE_ID] !== undefined) void report(rosterOf(partyOf(game.actors, game.users), state))
    if (changed.ownership !== undefined || changed.flags?.[MODULE_ID] !== undefined) relay?.refresh()
    configWindow?.refresh()
  })
  // The Cthulhu Mythos is an item of the sheet, and its actor does not get an update
  const observeItem = (item, changed) => {
    if (item.type === 'chase') reportIf('autoChase', chases.observe(item, changed))
    else if (item.parent && isMythosSkill(item)) tellMind(sanity.observe(item.parent))
  }
  Hooks.on('createItem', (item) => observeItem(item))
  Hooks.on('updateItem', observeItem)
  Hooks.on('deleteItem', (item) => {
    if (item.type === 'chase') reportIf('autoChase', chases.remove(item))
    else observeItem(item)
  })

  // `combatStart` only runs in the browser of who pressed the button; this one runs in all of them
  Hooks.on('updateCombat', (combat) => {
    const event = combats.observe(combat)
    if (setting('autoCombat')) void report(event)
  })
  Hooks.on('deleteCombat', (combat) => {
    const event = combats.remove(combat)
    if (setting('autoCombat')) void report(event)
  })

  Hooks.on('updateChatMessage', (message, changed) => {
    tellPush(message, pushes.observe(message, changed))
    tellCard(message, changed)
    reportIf('autoChase', chases.observeCard(message, changed))
  })
  Hooks.on('createChatMessage', (message) => {
    tellPush(message, pushes.observe(message))
    tellCard(message)
  })

  Hooks.on('updateScene', (scene, changed) => {
    followScene(scene, changed, { report: (event) => void report(event), readState: () => (isConnected() ? state : null) })
  })
  Hooks.on('pauseGame', (paused) => reportIf('autoPause', [{ type: 'session.pause', paused: paused === true }]))
}

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms))

/** Until the 3D dice of this message fall, or at once without them. */
function waitForDice(message) {
  if (!game.modules.get('dice-so-nice')?.active || game.dice3d?.isEnabled?.() === false) return Promise.resolve()
  return new Promise((resolve) => {
    const finish = () => {
      clearTimeout(timer)
      Hooks.off('diceSoNiceRollComplete', hook)
      resolve()
    }
    const hook = Hooks.on('diceSoNiceRollComplete', (id) => { if (id === message.id) finish() })
    const timer = setTimeout(finish, DICE_MS)
  })
}

function tellPush(message, push) {
  // Every Keeper hears the hooks, and only one speaks
  if (!push || !connection || !setting('autoPush')) return
  void report({ type: 'roll.push_start' })
  void Promise.all([sleep(PUSH_SUSPENSE_MS), waitForDice(message)]).then(() => report({ type: 'roll.push_end', result: push.result }))
}

// What Foundry takes only now: settings, keys and types of data. A query may also arrive before `ready`
Hooks.once('init', () => {
  configWindow = createConfigWindow({
    ...context,
    title: 'TENEBRISONA.Config.title',
    readSetting: setting,
    saveSetting: (key, value) => (setting(key) === value ? undefined : game.settings.set(MODULE_ID, key, value)),
    reconnect: () => {
      clearTimeout(restartTimer)
      start()
    },
    readDiagnosis: () => ({ status, appVersion: lobby?.appVersion, moduleVersion: game.modules.get(MODULE_ID)?.version }),
    readLobby,
    readPeople: () => state?.investigators ?? null,
    readPairs: () => pairsOf({
      actors: game.actors, users: game.users, tokens: globalThis.canvas?.scene?.tokens, state, isReady: (id) => relay?.isReady(id) === true
    }),
    importParty
  })
  registerSettings()
  registerKeys(MODULE_ID, { perform, readState, togglePanel: hud.toggle })
  registerTrigger({
    readState,
    isSpeaking: () => connection !== null && isSpeaker(game.user, game.users),
    speak: report,
    warn: ({ scene, effect, whisper, action }) => ui.notifications.warn(text('Cue.unknown', { name: { scene, effect, whisper }[action] || '—' }))
  })
  if (CONFIG.queries) CONFIG.queries[QUERY] = takeQuery
  registerCues(text)
})

/** What only the Keeper sees. */
const forKeeper = (listener) => (...args) => { if (game.user?.isGM) listener(...args) }
Hooks.on('getSceneControlButtons', forKeeper((controls) => addHudButton(controls, { text, toggle: hud.toggle, status: summaryOf() })))
Hooks.on('renderSceneControls', forKeeper(() => markHudButton(text, summaryOf())))
Hooks.on('renderSceneConfig', (app, html) => addSceneFields(app, html, { text, scenes: state?.scenes ?? [] }))
Hooks.on('renderPlaylistDirectory', forKeeper((_app, element) => plate.add(element)))
Hooks.on('renderActorSheetV2', (app, element) => sheets.addToSheet(app, element))
Hooks.on('renderChatMessageHTML', (message, element) => sheets.addToCard(message, element))
Hooks.on('getProseMirrorMenuDropDowns', forKeeper((_menu, menus) => addMenu(menus, { text, state })))
Hooks.on('createProseMirrorEditor', forKeeper((_uuid, plugins) => addDropPlugin(plugins)))
Hooks.on('hotbarDrop', (hotbar, data, slot) => onHotbarDrop(hotbar, data, slot))
// The volume of the whispers is for who plays: the Keeper never hears one
Hooks.on('renderSettingsConfig', forKeeper((_app, element) => {
  const root = element?.querySelector ? element : element?.[0]
  root?.querySelector(`[name="${MODULE_ID}.whisperVolume"]`)?.closest('.form-group')?.remove()
}))

Hooks.once('ready', () => {
  game.tenebrisona = api
  const module = game.modules.get(MODULE_ID)
  if (module) module.api = api
  game.socket.on(CHANNEL, takePacket)
  if (!game.user.isGM) setWhisperVolume = listenToWhispers()
  else listenToCues(performCue, text)
  const sheetsNow = [...game.actors, ...unlinkedInvestigators(game.scenes ?? [], game.actors)]
  sanity.seed(sheetsNow)
  conditions.seed(sheetsNow)
  chases.seed(game.items ?? [])
  combats.seed(game.combats)
  start()
  listen()
})
