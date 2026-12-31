/** The panel of the Keeper: the session as Tenebrisona tells it, and everything that a scene may ask for. */
import { createRows, fillSelect, icon, make, write } from './dom.mjs'
import { dragDataOf, makeDraggable } from './hotbar.mjs'
import { button, createBoutControl, createInvestigationPicker, createListenerSign, createWhisperPicker, targetOfPerson } from './parts.mjs'

const LEVELS = [1, 2, 3]
const STYLES = ['foot', 'vehicle', 'underground', 'cosmic']
const ROLES = ['flee', 'pursue']
/** As in the track: far on the left, caught on the right. */
const DISTANCES = [5, 4, 3, 2, 1]
const OUTCOMES = ['escaped', 'caught', 'aborted']
const CHANNELS = ['music', 'ambience', 'sfx']
const TABS = ['stage', 'tension', 'cast']
/** Dragging a volume sends no more than one value in this time. */
const VOLUME_MS = 120

const press = (node, isPressed) => node.setAttribute('aria-pressed', String(isPressed))

/** `send` gets the last value at the end, however many came before it. */
function throttled(send) {
  let timer = null
  let next
  const run = () => {
    timer = null
    if (next === undefined) return
    const value = next
    next = undefined
    timer = setTimeout(run, VOLUME_MS)
    send(value)
  }
  return (value) => {
    next = value
    if (timer === null) run()
  }
}

/** The three pages of the panel. The arrows change between them, as in any list of tabs. */
function createTabs(text, pages) {
  const tabs = TABS.map((id) => make('button', { type: 'button', role: 'tab', id: `tenebrisona-tab-${id}`, 'aria-controls': `tenebrisona-page-${id}` }, text(`Hud.${id}`)))
  const show = (index) => tabs.forEach((tab, i) => {
    tab.setAttribute('aria-selected', String(i === index))
    tab.tabIndex = i === index ? 0 : -1
    pages[i].hidden = i !== index
  })
  pages.forEach((page, i) => {
    for (const [name, value] of Object.entries({ role: 'tabpanel', id: `tenebrisona-page-${TABS[i]}`, 'aria-labelledby': tabs[i].id })) page.setAttribute(name, value)
  })
  tabs.forEach((tab, i) => {
    tab.addEventListener('click', () => show(i))
    tab.addEventListener('keydown', (event) => {
      const step = { ArrowRight: 1, ArrowLeft: -1 }[event.key]
      if (!step) return
      event.preventDefault()
      // The arrows also move the tokens
      event.stopPropagation()
      const next = (i + step + tabs.length) % tabs.length
      show(next)
      tabs[next].focus()
    })
  })
  show(0)
  return make('div', { class: 'tenebrisona-tabs', role: 'tablist', 'aria-label': 'Tenebrisona' }, ...tabs)
}

/**
 * Its elements are made once and change in place, so that the focus of the keyboard stays where it is. `perform` sends
 * an event, and says by itself when it failed.
 */
export function createPanel({ text, perform, openCast }) {
  let state = null
  /** `event` may be a function, read at the click. */
  const act = (content, event, attributes) => button(content, () => void perform(typeof event === 'function' ? event() : event), attributes)
  const row = (key, ...children) => make('div', { class: 'tenebrisona-row', role: 'group', 'aria-label': text(`Hud.${key}`) },
    make('span', { class: 'tenebrisona-label', 'aria-hidden': 'true' }, text(`Hud.${key}`)), make('div', { class: 'tenebrisona-controls' }, ...children))
  const section = (key, list) => {
    const empty = make('p', { class: 'tenebrisona-note' }, text(`Hud.${key}_empty`))
    const node = make('section', { class: 'tenebrisona-section' }, make('h3', {}, text(`Hud.${key}`)), list, empty)
    return { node, update: (items) => { empty.hidden = items.length > 0 } }
  }
  const drag = (kind, list, id) => () => {
    const items = state?.[list] ?? []
    return dragDataOf(kind, items.find((item) => item.id === id) ?? { id, name: '' }, items)
  }

  // Above the tabs: what the whole table feels
  const status = make('p', { class: 'tenebrisona-status', role: 'status' })
  const lobby = createInvestigationPicker({ text, perform })
  const sanity = make('strong')
  const threshold = make('span')
  const dialogue = act([icon('fa-comments'), text('Hud.dialogue')], () => ({ type: 'submix.dialogue', active: !state?.submix.dialogueMode }))
  const mutes = CHANNELS.map((channel) => act(text(`Hud.mute_${channel}`), () => ({ type: 'submix.mute', channel, muted: !state?.submix[`${channel}Muted`] }),
    { class: 'tenebrisona-mute', 'aria-label': text(`Hud.muteLabel_${channel}`), title: text(`Hud.muteLabel_${channel}`) }))
  const pause = act([icon('fa-pause'), text('Hud.pause')], () => ({ type: 'session.pause', paused: !state?.isPaused }))
  const stop = act([icon('fa-stop'), text('Hud.stop')], { type: 'audio.stop_all' }, { class: 'tenebrisona-stop' })
  const summary = make('div', { class: 'tenebrisona-summary' },
    make('div', { class: 'tenebrisona-controls', role: 'group', 'aria-label': text('Hud.sanity') }, make('span', { class: 'tenebrisona-label', 'aria-hidden': 'true' }, text('Hud.sanity')), sanity, threshold),
    make('div', { class: 'tenebrisona-controls' }, dialogue, ...mutes, pause, stop))

  // The stage
  const sceneList = make('ul', { class: 'tenebrisona-list' })
  const updateScenes = createRows(sceneList, ({ id }) => {
    const sign = icon('fa-play')
    const name = make('span', { class: 'tenebrisona-name' })
    let isActive = false
    const toggle = act([sign, name], () => (isActive ? { type: 'scene.stop', id } : { type: 'scene.play', nameOrId: id }), { class: 'tenebrisona-item' })
    const sting = act([icon('fa-bolt'), text('Hud.sting')], { type: 'scene.sting' })
    makeDraggable(toggle, drag('scene', 'scenes', id))
    return {
      node: make('li', {}, toggle, sting),
      update(scene) {
        isActive = scene.isActive
        write(name, scene.name)
        press(toggle, isActive)
        sign.className = `fa-solid ${isActive ? 'fa-stop' : 'fa-play'}`
        sting.hidden = scene.kind !== 'continuous'
        // It strikes in the atmosphere that is on
        sting.disabled = !(isActive && scene.hasStings)
      }
    }
  })
  const playlistList = make('ul', { class: 'tenebrisona-list' })
  const updatePlaylists = createRows(playlistList, ({ id }) => {
    const sign = icon('fa-play')
    const name = make('span', { class: 'tenebrisona-name' })
    const track = make('span', { class: 'tenebrisona-track' })
    const toggle = act([sign, name, track], { type: 'playlist.toggle', id }, { class: 'tenebrisona-item' })
    const next = act(icon('fa-forward-step'), { type: 'playlist.next' }, { 'aria-label': text('Hud.next'), title: text('Hud.next') })
    makeDraggable(toggle, drag('playlist', 'playlists', id))
    return {
      node: make('li', {}, toggle, next),
      update(playlist) {
        write(name, playlist.name)
        write(track, playlist.currentTrack ?? '')
        press(toggle, playlist.isPlaying)
        sign.className = `fa-solid ${playlist.isPlaying ? 'fa-stop' : 'fa-play'}`
        next.disabled = !playlist.isPlaying
      }
    }
  })
  const loopList = make('ul', { class: 'tenebrisona-list' })
  const updateLoops = createRows(loopList, ({ id }) => {
    const sign = icon('fa-play')
    const name = make('span', { class: 'tenebrisona-name' })
    const toggle = act([sign, name], { type: 'loop.toggle', id }, { class: 'tenebrisona-item' })
    const volume = make('input', { type: 'range', min: 0, max: 1, step: 0.01 })
    const send = throttled((value) => void perform({ type: 'loop.volume', id, volume: value }))
    let isHeld = false
    volume.addEventListener('input', () => {
      isHeld = true
      send(volume.valueAsNumber)
    })
    volume.addEventListener('change', () => { isHeld = false })
    makeDraggable(toggle, drag('loop', 'loops', id))
    return {
      node: make('li', {}, toggle, volume),
      update(loop) {
        write(name, loop.title)
        press(toggle, loop.isPlaying)
        sign.className = `fa-solid ${loop.isPlaying ? 'fa-stop' : 'fa-play'}`
        volume.setAttribute('aria-label', `${text('Hud.volume')}: ${loop.title}`)
        // An answer to an older value would pull it from under the finger
        if (!isHeld) volume.value = loop.volume
      }
    }
  })
  const effectList = make('ul', { class: 'tenebrisona-effects' })
  const updateEffects = createRows(effectList, ({ id }) => {
    const number = make('kbd', { 'aria-hidden': 'true' })
    const name = make('span', { class: 'tenebrisona-name' })
    const fire = act([number, name], { type: 'effect.fire', id })
    makeDraggable(fire, drag('effect', 'effects', id))
    return {
      node: make('li', {}, fire),
      update(effect, index) {
        write(name, effect.title)
        write(number, index < 9 ? index + 1 : '')
        number.hidden = index >= 9
        fire.classList.toggle('is-playing', effect.isPlaying)
      }
    }
  })
  const scenes = section('scenes', sceneList)
  const playlists = section('playlists', playlistList)
  const loops = section('loops', loopList)
  const effects = section('effects', effectList)
  const stage = make('div', { class: 'tenebrisona-page' }, scenes.node, effects.node, playlists.node, loops.node,
    make('p', { class: 'tenebrisona-note' }, text('Hud.dragHint')))

  // The tension and the chase
  const levels = LEVELS.map((level) => act('I'.repeat(level), { type: 'mythos.level', level }, { 'aria-label': `${text('Hud.mythos')} ${level}` }))
  const vacuumIcon = icon('fa-volume-high')
  const vacuum = act([vacuumIcon, text('Hud.vacuum')], () => ({ type: 'mythos.vacuum', active: !state?.isVacuum }))
  const hold = act([icon('fa-hand'), text('Hud.hold')], () => (state?.isPushing ? { type: 'roll.push_end', result: null } : { type: 'roll.push_start' }))
  const results = [['success', 'fa-check'], ['fail', 'fa-xmark']].map(([result, sign]) => act([icon(sign), text(`Hud.${result}`)], { type: 'roll.push_end', result }))
  const style = make('select', { 'aria-label': text('Hud.style') })
  fillSelect(style, STYLES.map((value) => ({ value, label: text(`Hud.style_${value}`) })))
  const role = make('select', { 'aria-label': text('Hud.role') })
  fillSelect(role, ROLES.map((value) => ({ value, label: text(`Hud.role_${value}`) })))
  const start = act([icon('fa-person-running'), text('Hud.start')], () => ({ type: 'chase.start', style: style.value, role: role.value }))
  const steps = DISTANCES.map((distance) => act(String(distance), { type: 'chase.distance', distance }, { 'aria-label': `${text('Hud.distance')} ${distance}` }))
  const chaseStatus = make('p', { class: 'tenebrisona-note', role: 'status' })
  const running = make('div', { class: 'tenebrisona-running' }, chaseStatus, row('distance', ...steps),
    row('obstacle', act(text('Hud.obstacleFailed'), { type: 'chase.obstacle', result: 'failed' }), act(text('Hud.obstacleCleared'), { type: 'chase.obstacle', result: 'cleared' })),
    row('ending', ...OUTCOMES.map((outcome) => act(text(`Hud.${outcome}`), { type: 'chase.end', outcome }))))
  const idle = make('div', { class: 'tenebrisona-controls' }, style, role, start)
  const tension = make('div', { class: 'tenebrisona-page' },
    row('mythos', ...levels, vacuum), row('push', hold, ...results),
    make('section', { class: 'tenebrisona-section' }, make('h3', {}, text('Hud.chase')), idle, running))

  // Who is at the table
  const castList = make('ul', { class: 'tenebrisona-cast' })
  const updateCast = createRows(castList, () => {
    let person
    const readTarget = () => targetOfPerson(person)
    const name = make('strong', { class: 'tenebrisona-name' })
    const points = make('span', { class: 'tenebrisona-points' })
    const phase = make('span', { class: 'tenebrisona-phase' })
    const ear = createListenerSign(text)
    const change = [[-1, 'loss'], [-5, 'loss'], [1, 'gain']].map(([amount, type]) => act(amount > 0 ? `+${amount}` : `−${-amount}`,
      () => ({ type: `sanity.${type}`, ...readTarget(), points: Math.abs(amount) }), { 'aria-label': `${text('Hud.sanity')} ${amount > 0 ? '+' : ''}${amount}` }))
    const checks = [[true, 'intPassed'], [false, 'intFailed']].map(([passed, key]) => act(text(`Hud.${key}`), () => ({ type: 'sanity.int_check', ...readTarget(), passed })))
    const intelligence = make('div', { class: 'tenebrisona-controls' }, ...checks)
    const bout = createBoutControl({ text, perform, readTarget })
    const whisper = createWhisperPicker({ text, perform, readTarget })
    return {
      node: make('li', { class: 'tenebrisona-person' }, make('div', { class: 'tenebrisona-controls' }, name, points, ...change), make('div', { class: 'tenebrisona-controls' }, phase, ear.node), intelligence, bout.node, whisper.node),
      update(next) {
        person = next
        write(name, person.characterName)
        write(points, `${person.sanity}/${person.maxSanity}`)
        const words = [person.isDead ? text('Phase.dead') : text(`Phase.${person.phase}`)]
        if (person.bout) words.push(`${text(`Bout.${person.bout.kind}`)}, ${text('Hud.rounds', { rounds: person.bout.rounds })}`)
        if (person.insanity) words.push(text(`Phase.${person.insanity}`))
        if (person.dayLoss > 0) words.push(text('Hud.dayLoss', { loss: person.dayLoss }))
        write(phase, words.join(' · '))
        for (const node of change) node.disabled = person.isDead || person.phase === 'permanent'
        const isAsked = person.phase === 'int_check'
        const hadFocus = intelligence.contains(document.activeElement)
        intelligence.hidden = !isAsked
        bout.update(person, person.phase === 'bout_due' && !person.isDead)
        if (hadFocus && !isAsked) change[0].focus()
        ear.update(person)
        whisper.update(state, person)
      }
    }
  })
  const cast = section('investigators', castList)
  const castPage = make('div', { class: 'tenebrisona-page' }, cast.node, button([icon('fa-users'), text('Hud.openCast')], () => void openCast()))

  const pages = [stage, tension, castPage]
  const tabs = createTabs(text, pages)
  const controls = make('fieldset', { class: 'tenebrisona-body' }, summary, tabs, ...pages)
  const moveFocus = (from, to) => { if (from.contains(document.activeElement)) to.focus() }

  function update(next, isConnected, nextLobby = null) {
    state = next
    write(status, next ? next.investigation.title : text(isConnected ? 'Hud.noSession' : 'Hud.disconnected'))
    status.classList.toggle('is-live', next !== null)
    lobby.node.hidden = next !== null || !isConnected
    lobby.update(nextLobby, isConnected)
    controls.disabled = next === null
    write(sanity, next?.groupSanity ?? '—')
    write(threshold, next && next.groupSanity !== null ? text(`Hud.threshold_${next.groupThreshold}`) : '')
    if (!next) return
    press(dialogue, next.submix.dialogueMode)
    mutes.forEach((node, i) => press(node, next.submix[`${CHANNELS[i]}Muted`]))
    press(pause, next.isPaused)
    // The clock only runs in Ao Vivo
    pause.disabled = !next.isLive
    pause.title = next.isLive ? '' : text('Hud.pauseHint')

    for (const [part, fill, items] of [[scenes, updateScenes, next.scenes], [playlists, updatePlaylists, next.playlists], [loops, updateLoops, next.loops], [effects, updateEffects, next.effects], [cast, updateCast, next.investigators]]) {
      part.update(items)
      fill(items)
    }

    levels.forEach((node, index) => press(node, next.mythosLevel === LEVELS[index]))
    press(vacuum, next.isVacuum)
    vacuumIcon.className = `fa-solid ${next.isVacuum ? 'fa-volume-xmark' : 'fa-volume-high'}`
    press(hold, next.isPushing)
    if (!next.isPushing) for (const node of results) moveFocus(node, hold)
    for (const node of results) node.disabled = !next.isPushing

    const { chase } = next
    if (chase.isActive === running.hidden) {
      const from = chase.isActive ? idle : running
      const hadFocus = from.contains(document.activeElement)
      idle.hidden = chase.isActive
      running.hidden = !chase.isActive
      if (hadFocus) (chase.isActive ? steps[DISTANCES.indexOf(chase.distance)] : start).focus()
    }
    idle.hidden = chase.isActive
    running.hidden = !chase.isActive
    write(chaseStatus, chase.isActive ? `${text(`Hud.style_${chase.style}`)} · ${text(`Hud.role_${chase.role}`)} · ${text('Hud.round', { round: chase.round })}` : '')
    steps.forEach((node, index) => press(node, chase.isActive && chase.distance === DISTANCES[index]))
  }

  return { element: make('div', { class: 'tenebrisona-panel' }, status, lobby.node, controls), update }
}

/** The window of Foundry around an element that is made once. It is made when it first opens. */
export function createWindow({ id, title, icon: sign, width, height, build, refresh }) {
  let app = null
  /** Foundry makes one for each click in its settings, and there is only one element to show. */
  const define = () => {
    const { ApplicationV2 } = foundry.applications.api
    let element
    return class TenebrisonaWindow extends ApplicationV2 {
      static DEFAULT_OPTIONS = {
        id,
        classes: ['tenebrisona-hud'],
        window: { title, icon: `fa-solid ${sign}`, resizable: true },
        position: { width, height }
      }

      constructor(options) {
        if (app) return app
        super(options)
        app = this
      }

      async _renderHTML() {
        element ??= build()
        refresh()
        return element
      }

      _replaceHTML(result, content) {
        if (result.parentElement !== content) content.replaceChildren(result)
      }
    }
  }
  let Window = null
  const getClass = () => (Window ??= define())
  const open = () => new (getClass())().render({ force: true })
  return { getClass, open, toggle: () => (app?.rendered ? app.close() : open()) }
}

export function createHud({ text, perform, readState, readLobby = () => null, isConnected, openCast }) {
  let panel = null
  const refresh = () => panel?.update(readState(), isConnected(), readLobby())
  const { open, toggle } = createWindow({
    id: 'tenebrisona-hud', title: 'Tenebrisona', icon: 'fa-masks-theater', width: 440, height: 640, refresh,
    build: () => {
      panel = createPanel({ text, perform, openCast })
      return panel.element
    }
  })
  return { refresh, open, toggle }
}

/** A button beside the ones of the tokens. From version 13 on, the controls are named; before it, they were a list. */
export function addHudButton(controls, { text, toggle, status = 'off' }) {
  const tool = { name: 'tenebrisona', title: titleOf(text, status), icon: 'fa-solid fa-masks-theater', button: true, visible: true }
  if (Array.isArray(controls)) controls.find(({ name }) => name === 'token')?.tools.push({ ...tool, onClick: toggle })
  else if (controls.tokens?.tools) controls.tokens.tools.tenebrisona = { ...tool, order: Object.keys(controls.tokens.tools).length, onChange: () => toggle() }
}

/** `status` is 'live', 'waiting' or 'off'. */
const titleOf = (text, status) => `${text('Hud.open')}: ${text(`Status.short_${status}`)}`

/** The button that is on the screen, without building the controls of the map again. */
export function markHudButton(text, status) {
  const tool = document.querySelector?.('#scene-controls [data-tool="tenebrisona"]')
  if (!tool) return
  tool.classList.toggle('tenebrisona-live', status === 'live')
  tool.classList.toggle('tenebrisona-waiting', status === 'waiting')
  tool.setAttribute('aria-label', titleOf(text, status))
}
