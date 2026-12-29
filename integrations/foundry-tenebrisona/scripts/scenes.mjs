/** The scene of Tenebrisona that a map of Foundry starts when it is activated. */
import { make } from './dom.mjs'
import { MODULE_ID, findNamed, resolveCue, sceneEventsOf } from './logic.mjs'

/** How long Foundry may take to start the playlist of the map that was activated. */
const PLAYLIST_MS = 5000
/** No scene has this name: the names have no spaces at their ends. */
const BY_HAND = ' '

/**
 * The scenes of the session in a list, and a field for a name that is not there: of another investigation, or while
 * Tenebrisona is off. Only one of them has the name that the form saves, so there is always one answer.
 */
function createSceneField({ text, scenes, id, value }) {
  const name = `flags.${MODULE_ID}.sceneName`
  const isKnown = value === '' || findNamed(scenes, value) !== undefined
  const input = make('input', { type: 'text', value, maxlength: 200, autocomplete: 'off', placeholder: text('Scene.byHandHint'), 'aria-label': text('Scene.byHand') })
  if (scenes.length === 0) {
    input.id = id
    input.name = name
    return [input]
  }
  const known = findNamed(scenes, value)?.name
  const select = make('select', { id },
    make('option', { value: '', selected: value === '' }, text('Scene.none')),
    ...scenes.map((scene) => make('option', { value: scene.name, selected: scene.name === known }, scene.name)),
    make('option', { value: BY_HAND, selected: !isKnown }, text('Scene.byHand')))
  const choose = () => {
    const isByHand = select.value === BY_HAND
    // It keeps its place when it is not in use, so that the window does not jump
    input.style.visibility = isByHand ? 'visible' : 'hidden'
    input.disabled = !isByHand
    ;[select, input].forEach((node) => node.removeAttribute('name'))
    ;(isByHand ? input : select).setAttribute('name', name)
  }
  select.addEventListener('change', () => {
    choose()
    if (!input.disabled) input.focus()
  })
  choose()
  return [select, input]
}

/** Adds the choices to the settings of a map. The form of Foundry saves them, by their names. */
export function addSceneFields(app, html, { text, scenes }) {
  const root = html?.querySelector ? html : html?.[0]
  if (!game.user.isGM || !root || root.querySelector('.tenebrisona-scene')) return
  const flags = (app.document ?? app.object)?.flags?.[MODULE_ID] ?? {}
  const id = `tenebrisona-${app.id ?? 'scene'}`
  const group = (key, ...fields) => make('div', { class: 'form-group' },
    make('label', { for: `${id}-${key}` }, text(`Scene.${key}.name`)),
    make('div', { class: 'form-fields' }, ...fields),
    make('p', { class: 'hint' }, text(`Scene.${key}.hint`)))

  const level = make('select', { id: `${id}-mythosLevel`, name: `flags.${MODULE_ID}.mythosLevel` },
    ...['', '1', '2', '3'].map((value) => make('option', { value, selected: value === String(flags.mythosLevel ?? '') },
      value === '' ? text('Scene.keep') : 'I'.repeat(Number(value)))))
  const stops = make('input', { id: `${id}-stopsPlaylist`, type: 'checkbox', name: `flags.${MODULE_ID}.stopsPlaylist`, checked: flags.stopsPlaylist === true })
  const fields = make('fieldset', { class: 'tenebrisona-scene' }, make('legend', {}, 'Tenebrisona'),
    group('sceneName', ...createSceneField({ text, scenes, id: `${id}-sceneName`, value: String(flags.sceneName ?? '').trim() })),
    group('mythosLevel', level), group('stopsPlaylist', stops))

  // After the playlist of the map, which is the same kind of choice, and never inside its fieldset
  const playlist = root.querySelector('[name="playlist"]')
  const neighbour = playlist?.closest('fieldset') ?? playlist?.closest('.form-group')
  if (neighbour) neighbour.after(fields)
  else (root.querySelector('.tab:last-of-type') ?? (root.matches('form') ? root : root.querySelector('form')) ?? root).append(fields)
}

/** Foundry starts the playlist of the map by itself, before or after telling that the map is active. */
function silencePlaylist({ playlist }) {
  if (!playlist) return
  if (playlist.playing) return void playlist.stopAll()
  const stop = () => {
    clearTimeout(timer)
    Hooks.off('updatePlaylist', hook)
  }
  const hook = Hooks.on('updatePlaylist', (updated) => {
    if (updated.id !== playlist.id || !updated.playing) return
    stop()
    void updated.stopAll()
  })
  const timer = setTimeout(stop, PLAYLIST_MS)
}

/** `report` is only of the Keeper that speaks, and `readState` gives the session that plays the sound, or null. */
export function followScene(scene, changed, { report, readState }) {
  const state = readState()
  if (changed.active !== true || state === null) return
  const flags = scene.flags?.[MODULE_ID]
  const events = sceneEventsOf(flags).map((event) => resolveCue(event, state)).filter(Boolean)
  for (const event of events) report(event)
  if (flags?.stopsPlaylist === true && events.length > 0) silencePlaylist(scene)
}
