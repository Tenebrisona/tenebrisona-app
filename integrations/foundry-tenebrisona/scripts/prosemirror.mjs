/** The cues in the editor of the journals: a menu with what the session has, and the drops of the panel. */
import { textOfDrop } from './hotbar.mjs'
import { cueOf, cueText } from './logic.mjs'

/** A menu as tall as the screen is of no use to anybody. */
const MAX_ITEMS = 40
const PLACES = ['foot', 'vehicle', 'underground', 'cosmic']
const ENDS = ['escaped', 'caught', 'aborted']

/** Foundry writes the titles of a menu as HTML, and these names come from the Keeper. */
const escape = (text) => String(text).replace(/[&<>"']/g, (char) => `&#${char.charCodeAt(0)};`)

export function insertCue(cue, label) {
  return (state, dispatch, view) => {
    // Foundry only gives the view in some versions, and `dispatch` is of the same view
    const send = dispatch ?? view?.dispatch.bind(view)
    send?.(state.tr.insertText(`${cueText(cue, label)} `))
    return true
  }
}

export function menuEntries(text, state) {
  let last = 0
  const entry = (title, cue, label = title) => ({ action: `tenebrisona-${++last}`, title: escape(title), cmd: insertCue(cue, label) })
  const group = (key, children) => children.length > 0 && { action: `tenebrisona-${key}`, title: escape(text(`Menu.${key}`)), children }
  const named = (key, kind, items = []) => group(key, items.slice(0, MAX_ITEMS).map((item) => entry(item.name ?? item.title, cueOf(kind, item, items))))
  return [
    named('scenes', 'scene', state?.scenes),
    named('effects', 'effect', state?.effects),
    named('playlists', 'playlist', state?.playlists),
    named('loops', 'loop', state?.loops),
    group('mythos', [1, 2, 3].map((level) => entry(`${text('Hud.mythos')} ${'I'.repeat(level)}`, `mythos:${level}`))),
    group('vacuum', [entry(text('Menu.vacuumOn'), 'vacuum:on'), entry(text('Menu.vacuumOff'), 'vacuum:off')]),
    group('dialogue', [entry(text('Menu.dialogueOn'), 'dialogue:on'), entry(text('Menu.dialogueOff'), 'dialogue:off')]),
    group('chase', [
      ...PLACES.map((place) => entry(`${text('Menu.chaseStart')}: ${text(`Hud.style_${place}`)}`, `chase:${place}`)),
      ...ENDS.map((end) => entry(`${text('Menu.chaseEnd')}: ${text(`Hud.${end}`)}`, `chase:end:${end}`))
    ]),
    group('others', [entry(text('Hud.sting'), 'sting'), entry(text('Hud.stop'), 'stop')])
  ].filter(Boolean)
}

export function addMenu(menus, { text, state }) {
  menus.tenebrisona = { title: 'Tenebrisona', cssClass: 'tenebrisona', entries: menuEntries(text, state) }
}

/** Before the plugin of Foundry, which takes any drop that has a type and then finds nothing to write. */
export function addDropPlugin(plugins) {
  const { Plugin } = globalThis.ProseMirror ?? {}
  if (!Plugin) return
  const others = { ...plugins }
  for (const key of Object.keys(plugins)) delete plugins[key]
  plugins.tenebrisona = new Plugin({
    props: {
      handleDrop(view, event) {
        const words = textOfDrop(event.dataTransfer?.getData('text/plain') ?? '')
        if (words === null) return false
        const place = view.posAtCoords({ left: event.clientX, top: event.clientY })
        view.dispatch(view.state.tr.insertText(words, place?.pos ?? view.state.selection.from))
        event.preventDefault()
        event.stopPropagation()
        return true
      }
    }
  })
  Object.assign(plugins, others)
}
