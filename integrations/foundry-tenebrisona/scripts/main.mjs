import { createConnection } from './connection.mjs'
import {
  MODULE_ID, createCombatTracker, createSanityTracker, isInvestigator, isSpeaker, newPushedRollOf, partyOf, pushedRollOf, resolveTarget
} from './logic.mjs'
import { createWhisperListener, createWhisperRelay } from './whispers.mjs'

/** Between the pushed roll and its result, so that the tension is heard. */
const PUSH_SUSPENSE_MS = 2500
const CHANNEL = `module.${MODULE_ID}`
const QUERY = `${MODULE_ID}.whisper`
/** A piece of a file on a slow connection. */
const QUERY_MS = 30_000

const sanity = createSanityTracker()
const combats = createCombatTracker()
let connection = null
let state = null
let restartTimer
/** Only in the browser of the Keeper that speaks. */
let relay = null
/** Only in the browser of a player. */
let listener = null

const setting = (key) => game.settings.get(MODULE_ID, key)
const text = (key) => game.i18n.localize(`TENEBRISONA.${key}`)

/** An automatic event: a failure is not the problem of who is playing. */
function report(event) {
  if (!event || !connection?.isConnected || state === null) return
  connection.send(event).catch((error) => console.warn(error.message))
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
  if (packet?.to !== game.user.id) return
  const sender = game.users.get(typeof senderId === 'string' ? senderId : packet.from)
  if (!sender) return
  if (game.user.isGM) relay?.hear(sender.id, packet)
  else if (sender.isGM) listener?.receive(packet)
}

const others = (isKeeper) => [...game.users].filter((user) => user.active && user.isGM === isKeeper && user.id !== game.user.id)

function start() {
  // Closing on purpose tells nobody
  relay?.stopAll()
  connection?.close()
  connection = null
  relay = null
  state = null
  const { user, users, system, version } = game
  if (!isSpeaker(user, users) || !setting('enabled') || !setting('token')) return
  const current = createConnection({
    onWhisper: (message) => relay?.receive(message),
    port: setting('port'),
    token: setting('token').trim(),
    client: `Foundry VTT ${version ?? ''} (${system?.id ?? '?'})`,
    onState: (next) => {
      const hadSession = state !== null
      state = next
      if (!hadSession && next !== null) {
        report(partyOf(game.actors, game.users))
        // It may have ended while Tenebrisona was not listening. Without a combat before it, this changes nothing
        if (setting('autoCombat') && ![...game.combats].some(({ started }) => started)) report({ type: 'combat.end' })
      }
      Hooks.callAll('tenebrisona.state', next)
    },
    onStatus: (status) => {
      if (status === 'connected') relay?.restart()
      else {
        state = null
        relay?.stopAll()
      }
      const notify = { connected: 'info', disconnected: 'warn', unauthorized: 'error' }[status]
      // An http address other than localhost: the browser refuses without asking
      const isRefused = status === 'disconnected' && globalThis.isSecureContext === false
      ui.notifications[notify](text(isRefused ? 'Status.insecure' : `Status.${status}`))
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
    load: current.load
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
    config: game.user.isGM,
    type,
    default: value,
    ...options
  })
  add('enabled', Boolean, false, { onChange: restartSoon })
  add('port', Number, 6768, { onChange: restartSoon })
  add('token', String, '', { onChange: restartSoon })
  add('autoSanity', Boolean, true)
  add('autoCombat', Boolean, true)
  add('autoPush', Boolean, true)
  add('whisperVolume', Number, 0.6, {
    config: !game.user.isGM, range: { min: 0, max: 1, step: 0.05 }, onChange: (value) => setWhisperVolume?.(value)
  })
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
  stopAll: () => send({ type: 'audio.stop_all' }),
  /** Any event of the bridge. */
  send,
  /** The session as Tenebrisona last told it, or null. */
  get state() { return state }
}

function listen() {
  // Another Keeper came or left: who speaks may have changed
  Hooks.on('userConnected', () => setTimeout(() => {
    if (isSpeaker(game.user, game.users) !== (connection !== null)) start()
    relay?.refresh()
  }, 500))

  Hooks.on('createActor', (actor) => {
    sanity.observe(actor, {})
    if (isInvestigator(actor)) report(partyOf(game.actors, game.users))
    relay?.refresh()
  })
  Hooks.on('deleteActor', () => relay?.refresh())
  Hooks.on('updateActor', (actor, changed) => {
    const event = sanity.observe(actor, changed)
    if (setting('autoSanity')) report(event)
    if (changed.name !== undefined || changed.ownership !== undefined) report(partyOf(game.actors, game.users))
    if (changed.ownership !== undefined) relay?.refresh()
  })

  // `combatStart` only runs in the browser of who pressed the button; this one runs in all of them
  Hooks.on('updateCombat', (combat) => {
    const event = combats.observe(combat)
    if (setting('autoCombat')) report(event)
  })
  Hooks.on('deleteCombat', (combat) => {
    const event = combats.remove(combat)
    if (setting('autoCombat')) report(event)
  })

  Hooks.on('updateChatMessage', (message, changed) => tellPush(pushedRollOf(message, changed)))
  Hooks.on('createChatMessage', (message) => tellPush(newPushedRollOf(message)))
}

function tellPush(push) {
  if (!push || !setting('autoPush')) return
  report({ type: 'roll.push_start' })
  setTimeout(() => report({ type: 'roll.push_end', result: push.result }), PUSH_SUSPENSE_MS)
}

// Before `ready` there is no user, and the settings are only for the Keeper
Hooks.once('ready', () => {
  game.tenebrisona = api
  const module = game.modules.get(MODULE_ID)
  if (module) module.api = api
  registerSettings()
  if (CONFIG.queries) CONFIG.queries[QUERY] = (packet) => takePacket(packet)
  game.socket.on(CHANNEL, takePacket)
  if (!game.user.isGM) setWhisperVolume = listenToWhispers()
  sanity.seed(game.actors)
  combats.seed(game.combats)
  start()
  listen()
})
