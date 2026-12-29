/** What can be dragged out of the panel: to the macros, and to a journal. */
import { cueOf, cueText, cueLabel, parseCue } from './logic.mjs'

export const DRAG_TYPE = 'Tenebrisona'
const IMAGES = { scene: 'icons/svg/eye.svg', effect: 'icons/svg/terror.svg' }

/** The names are the ones of the cues: scene, playlist, loop or effect. */
export const dragDataOf = (action, item, items) => ({ type: DRAG_TYPE, action, id: item.id, name: item.name ?? item.title, cue: cueOf(action, item, items) })

export function makeDraggable(node, readData) {
  node.draggable = true
  node.addEventListener('dragstart', (event) => {
    // The window must not take it for itself
    event.stopPropagation()
    event.dataTransfer.effectAllowed = 'copy'
    event.dataTransfer.setData('text/plain', JSON.stringify(readData()))
  })
}

const isOurs = (data) => data?.type === DRAG_TYPE && typeof data.cue === 'string' && parseCue(data.cue) !== null

async function createMacro({ action, name, cue }, slot) {
  const { implementation } = foundry.documents?.Macro ?? { implementation: globalThis.Macro }
  const command = `game.tenebrisona.cue(${JSON.stringify(cue)})`
  const macro = [...(game.macros ?? [])].find((macro) => macro.command === command && macro.isOwner !== false) ??
    await implementation.create({ name: cueLabel(name), type: 'script', img: IMAGES[action] ?? 'icons/svg/sound.svg', command })
  if (macro) await game.user.assignHotbarMacro(macro, slot)
}

/** False tells Foundry that this drop was taken. */
export function onHotbarDrop(hotbar, data, slot) {
  if (data?.type !== DRAG_TYPE) return true
  if (game.user?.isGM && !hotbar?.locked && isOurs(data)) void createMacro(data, slot).catch((error) => console.warn(error))
  return false
}

/** The words that a drop writes in a journal, or null when it is of somebody else. */
export function textOfDrop(json) {
  try {
    const data = JSON.parse(json)
    return isOurs(data) ? cueText(data.cue, data.name) : null
  } catch {
    return null
  }
}
