import { createConnection } from './connection.mjs'
import {
  MODULE_ID, createCombatTracker, createSanityTracker, isSpeaker, partyOf, pushedRollOf, resolveTarget
} from './logic.mjs'

/** Between the pushed roll and its result, so that the tension is heard. */
const PUSH_SUSPENSE_MS = 2500

const sanity = createSanityTracker()
const combats = createCombatTracker()
let connection = null
let state = null
let restartTimer

const setting = (key) => game.settings.get(MODULE_ID, key)
const text = (key) => game.i18n.localize(`TENEBRISONA.${key}`)

/** An automatic event: a failure is not the problem of who is playing. */
function report(event) {
  if (!event || !connection?.isConnected || state === null) return
  connection.send(event).catch((error) => console.warn(error.message))
}

function start() {
  connection?.close()
  connection = null
  state = null
  const { user, users, system, version } = game
  if (!isSpeaker(user, users) || !setting('enabled') || !setting('token')) return
  connection = createConnection({
    port: setting('port'),
    token: setting('token').trim(),
    client: `Foundry VTT ${version ?? ''} (${system?.id ?? '?'})`,
    onState: (next) => {
      const hadSession = state !== null
      state = next
      if (!hadSession && next !== null) {
        report(partyOf(game.actors))
        // It may have ended while Tenebrisona was not listening. Without a combat before it, this changes nothing
        if (setting('autoCombat') && ![...game.combats].some(({ started }) => started)) report({ type: 'combat.end' })
      }
      Hooks.callAll('tenebrisona.state', next)
    },
    onStatus: (status) => {
      if (status !== 'connected') state = null
      const notify = { connected: 'info', disconnected: 'warn', unauthorized: 'error' }[status]
      ui.notifications[notify](text(`Status.${status}`))
    }
  })
}

/** Saving the settings changes several of them at once. */
function restartSoon() {
  clearTimeout(restartTimer)
  restartTimer = setTimeout(start, 200)
}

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
  }, 500))

  Hooks.on('createActor', (actor) => sanity.observe(actor, {}))
  Hooks.on('updateActor', (actor, changed) => {
    const event = sanity.observe(actor, changed)
    if (setting('autoSanity')) report(event)
    if (changed.name !== undefined || changed.ownership !== undefined) report(partyOf(game.actors))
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

  Hooks.on('updateChatMessage', (message, changed) => {
    const push = setting('autoPush') ? pushedRollOf(message, changed) : null
    if (!push) return
    report({ type: 'roll.push_start' })
    setTimeout(() => report({ type: 'roll.push_end', result: push.result }), PUSH_SUSPENSE_MS)
  })
}

// Before `ready` there is no user, and the settings are only for the Keeper
Hooks.once('ready', () => {
  game.tenebrisona = api
  const module = game.modules.get(MODULE_ID)
  if (module) module.api = api
  registerSettings()
  sanity.seed(game.actors)
  combats.seed(game.combats)
  start()
  listen()
})
