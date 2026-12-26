/** The panel of the Keeper: the session as Tenebrisona tells it, and the buttons that matter in the middle of a scene. */
import { icon, make } from './dom.mjs'

const LEVELS = [1, 2, 3]
const STYLES = ['foot', 'vehicle', 'underground', 'cosmic']
const OUTCOMES = ['escaped', 'caught', 'aborted']

/**
 * Its elements are made once and change in place, so that the focus of the keyboard stays where it is. `perform` sends
 * an event, and says by itself when it failed.
 */
export function createPanel({ text, perform }) {
  const button = (content, event, attributes = {}) => {
    const node = make('button', { type: 'button', ...attributes }, ...[content].flat())
    node.addEventListener('click', () => void perform(typeof event === 'function' ? event() : event))
    return node
  }
  const row = (key, ...children) => make('div', { class: 'tenebrisona-row', role: 'group', 'aria-label': text(`Hud.${key}`) },
    make('span', { class: 'tenebrisona-label', 'aria-hidden': 'true' }, text(`Hud.${key}`)), make('div', { class: 'tenebrisona-controls' }, ...children))

  let state = null
  const status = make('p', { class: 'tenebrisona-status', role: 'status' })
  const sanity = make('strong')
  const threshold = make('span')
  const levels = LEVELS.map((level) => button('I'.repeat(level), { type: 'mythos.level', level }, { 'aria-label': `${text('Hud.mythos')} ${level}` }))
  const vacuumIcon = icon('fa-volume-high')
  const vacuum = button([vacuumIcon, text('Hud.vacuum')], () => ({ type: 'mythos.vacuum', active: !state?.isVacuum }))

  const style = make('select', { 'aria-label': text('Hud.style') }, ...STYLES.map((value) => make('option', { value }, text(`Hud.style_${value}`))))
  const start = button([icon('fa-person-running'), text('Hud.start')], () => ({ type: 'chase.start', style: style.value }))
  const steps = make('span')
  const distance = make('span', { class: 'tenebrisona-distance', role: 'status' }, make('span', { class: 'tenebrisona-unseen' }, `${text('Hud.distance')} `), steps)
  const closer = button(icon('fa-minus'), { type: 'chase.distance', delta: -1 }, { 'aria-label': text('Hud.closer'), title: text('Hud.closer') })
  const farther = button(icon('fa-plus'), { type: 'chase.distance', delta: 1 }, { 'aria-label': text('Hud.farther'), title: text('Hud.farther') })
  const idle = make('div', { class: 'tenebrisona-controls' }, style, start)
  const running = make('div', { class: 'tenebrisona-controls' }, closer, distance, farther,
    ...OUTCOMES.map((outcome) => button(text(`Hud.${outcome}`), { type: 'chase.end', outcome })))

  const scene = make('select', { 'aria-label': text('Hud.scene') })
  const play = button([icon('fa-play'), text('Hud.play')], () => ({ type: 'scene.play', nameOrId: Number(scene.value) }))
  const stop = button([icon('fa-stop'), text('Hud.stop')], { type: 'audio.stop_all' }, { class: 'tenebrisona-stop' })
  const controls = make('fieldset', { class: 'tenebrisona-body' },
    row('sanity', sanity, threshold), row('mythos', ...levels, vacuum), row('chase', idle, running), row('scene', scene, play), stop)
  let scenes = ''
  const moveFocusTo = (node) => {
    node.disabled = false
    node.focus()
  }

  function update(next, isConnected) {
    state = next
    status.textContent = text(next ? 'Hud.live' : isConnected ? 'Hud.noSession' : 'Hud.disconnected')
    controls.disabled = next === null
    sanity.textContent = next?.groupSanity ?? '—'
    threshold.textContent = next && next.groupSanity !== null ? text(`Hud.threshold_${next.groupThreshold}`) : ''
    levels.forEach((node, index) => node.setAttribute('aria-pressed', String(next?.mythosLevel === LEVELS[index])))
    vacuum.setAttribute('aria-pressed', String(next?.isVacuum === true))
    vacuumIcon.className = `fa-solid ${next?.isVacuum ? 'fa-volume-xmark' : 'fa-volume-high'}`

    const chase = next?.chase
    const wasRunning = !running.hidden
    const hadFocus = idle.contains(document.activeElement) || running.contains(document.activeElement)
    idle.hidden = chase?.isActive === true
    running.hidden = !idle.hidden
    if (hadFocus && wasRunning === running.hidden) (running.hidden ? start : closer).focus()
    steps.textContent = chase ? `${chase.distance}/5` : ''
    // A button that turns off loses the focus of the keyboard
    if (chase?.distance === 1 && document.activeElement === closer) moveFocusTo(farther)
    if (chase?.distance === 5 && document.activeElement === farther) moveFocusTo(closer)
    closer.disabled = !chase || chase.distance <= 1
    farther.disabled = !chase || chase.distance >= 5

    // Writing the list again would close it while it is open
    const list = next?.scenes ?? []
    const key = JSON.stringify(list)
    if (key !== scenes) {
      scenes = key
      const chosen = scene.value
      scene.replaceChildren(...list.map(({ id, name }) => make('option', { value: id, selected: String(id) === chosen }, name)))
    }
    scene.disabled = list.length === 0
    play.disabled = list.length === 0
  }

  return { element: make('div', { class: 'tenebrisona-panel' }, status, controls), update }
}

/** The window of Foundry around the panel. It is made when it first opens. */
export function createHud({ text, perform, readState, isConnected }) {
  let panel = null
  let app = null
  const refresh = () => panel?.update(readState(), isConnected())
  const open = () => {
    if (!app) {
      const { ApplicationV2 } = foundry.applications.api
      panel = createPanel({ text, perform })
      class TenebrisonaHud extends ApplicationV2 {
        static DEFAULT_OPTIONS = {
          id: 'tenebrisona-hud',
          classes: ['tenebrisona-hud'],
          window: { title: 'Tenebrisona', icon: 'fa-solid fa-masks-theater' },
          position: { width: 360, height: 'auto' }
        }

        async _renderHTML() { return panel.element }

        _replaceHTML(element, content) {
          if (element.parentElement !== content) content.replaceChildren(element)
        }
      }
      app = new TenebrisonaHud()
    }
    refresh()
    return app.render({ force: true })
  }
  return { refresh, open, toggle: () => (app?.rendered ? app.close() : open()) }
}

/** A button beside the ones of the tokens. From version 13 on, the controls are named; before it, they were a list. */
export function addHudButton(controls, { text, toggle }) {
  const tool = { name: 'tenebrisona', title: text('Hud.open'), icon: 'fa-solid fa-masks-theater', button: true, visible: true }
  if (Array.isArray(controls)) controls.find(({ name }) => name === 'token')?.tools.push({ ...tool, onClick: toggle })
  else if (controls.tokens?.tools) controls.tokens.tools.tenebrisona = { ...tool, order: Object.keys(controls.tokens.tools).length, onChange: () => toggle() }
}
