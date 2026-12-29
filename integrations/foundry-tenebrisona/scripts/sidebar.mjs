/** A plate on top of the playlists of Foundry: what Tenebrisona is playing, without opening the panel. */
import { icon, make, write } from './dom.mjs'
import { button } from './parts.mjs'

/** What the table hears now, in few words. */
export function playingOf(state) {
  if (!state) return []
  return [
    ...state.scenes.filter(({ isActive }) => isActive).map(({ name }) => name),
    ...state.playlists.filter(({ isPlaying }) => isPlaying).map(({ name, currentTrack }) => (currentTrack ? `${name}: ${currentTrack}` : name)),
    ...state.loops.filter(({ isPlaying }) => isPlaying).map(({ title }) => title)
  ]
}

function createPlate({ text, perform, open, readState }) {
  const status = make('span', { role: 'status' })
  const playing = make('p', { class: 'tenebrisona-track' })
  const act = (sign, key, event) => button([icon(sign), text(key)], () => void perform(event()))
  const dialogue = act('fa-comments', 'Hud.dialogue', () => ({ type: 'submix.dialogue', active: !readState()?.submix.dialogueMode }))
  const vacuum = act('fa-volume-xmark', 'Hud.vacuum', () => ({ type: 'mythos.vacuum', active: !readState()?.isVacuum }))
  const node = make('section', { class: 'tenebrisona-plate tenebrisona-panel', 'aria-label': 'Tenebrisona' },
    make('div', { class: 'tenebrisona-controls' }, make('strong', {}, 'Tenebrisona'), status), playing,
    make('div', { class: 'tenebrisona-controls' }, dialogue, vacuum, button([icon('fa-masks-theater'), text('Hud.openShort')], () => void open())))
  return {
    node,
    update(state, summary) {
      write(status, text(`Status.short_${summary}`))
      status.className = `tenebrisona-sign is-${summary}`
      const names = playingOf(state)
      write(playing, names.length > 0 ? names.join(' · ') : state ? text('Hud.silence') : '')
      for (const [control, isOn] of [[dialogue, state?.submix.dialogueMode], [vacuum, state?.isVacuum]]) {
        control.disabled = !state
        control.setAttribute('aria-pressed', String(isOn === true))
      }
    }
  }
}

/** `readSummary` gives 'live', 'waiting' or 'off'. */
export function createPlaylistPlate(context) {
  // The list may also be in a window of its own
  const plates = new Set()
  const refresh = () => {
    for (const plate of plates) {
      if (plate.node.isConnected) plate.update(context.readState(), context.readSummary())
      else plates.delete(plate)
    }
  }
  return {
    refresh,
    add(element) {
      const root = element?.querySelector ? element : element?.[0]
      if (!root || root.querySelector('.tenebrisona-plate')) return
      const plate = createPlate(context)
      const header = root.querySelector('.directory-header')
      if (header) header.before(plate.node)
      else root.prepend(plate.node)
      plate.update(context.readState(), context.readSummary())
      plates.add(plate)
    }
  }
}
