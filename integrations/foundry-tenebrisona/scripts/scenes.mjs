/** The scene of Tenebrisona that a map of Foundry starts when it is activated. */
import { make } from './dom.mjs'
import { MODULE_ID, sceneEventsOf } from './logic.mjs'

/** How long Foundry may take to start the playlist of the map that was activated. */
const PLAYLIST_MS = 5000

/** Adds the choices to the settings of a map. The form of Foundry saves them, by their names. */
export function addSceneFields(app, html, { text, scenes }) {
  const root = html?.querySelector ? html : html?.[0]
  if (!game.user.isGM || !root || root.querySelector('.tenebrisona-scene')) return
  const flags = (app.document ?? app.object)?.flags?.[MODULE_ID] ?? {}
  const id = `tenebrisona-${app.id ?? 'scene'}`
  const group = (key, field, control = field) => make('div', { class: 'form-group' },
    make('label', { for: `${id}-${key}` }, text(`Scene.${key}.name`)),
    make('div', { class: 'form-fields' }, field),
    make('p', { class: 'hint' }, text(`Scene.${key}.hint`)), ...(control === field ? [] : [control]))

  const name = make('input', {
    id: `${id}-sceneName`, type: 'text', name: `flags.${MODULE_ID}.sceneName`, list: `${id}-scenes`, value: flags.sceneName ?? '', maxlength: 200, autocomplete: 'off'
  })
  const list = make('datalist', { id: `${id}-scenes` }, ...scenes.map((scene) => make('option', { value: scene.name })))
  const level = make('select', { id: `${id}-mythosLevel`, name: `flags.${MODULE_ID}.mythosLevel` },
    ...['', '1', '2', '3'].map((value) => make('option', { value, selected: value === String(flags.mythosLevel ?? '') },
      value === '' ? text('Scene.keep') : 'I'.repeat(Number(value)))))
  const stops = make('input', { id: `${id}-stopsPlaylist`, type: 'checkbox', name: `flags.${MODULE_ID}.stopsPlaylist`, checked: flags.stopsPlaylist === true })
  const fields = make('fieldset', { class: 'tenebrisona-scene' },
    make('legend', {}, 'Tenebrisona'), group('sceneName', name, list), group('mythosLevel', level), group('stopsPlaylist', stops))

  // Beside the playlist of the map, which is the same kind of choice
  const neighbour = root.querySelector('[name="playlist"]')?.closest('.form-group')
  if (neighbour) neighbour.before(fields)
  else (root.querySelector('.tab:last-of-type') ?? (root.matches('form') ? root : root.querySelector('form')) ?? root).append(fields)
  app.setPosition?.({ height: 'auto' })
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

/** `report` is only of the Keeper that speaks, and `isListening` tells whether there is a session to play the sound. */
export function followScene(scene, changed, { report, isListening }) {
  if (changed.active !== true || !isListening()) return
  const flags = scene.flags?.[MODULE_ID]
  const events = sceneEventsOf(flags)
  events.forEach(report)
  if (flags?.stopsPlaylist === true && events.length > 0) silencePlaylist(scene)
}
