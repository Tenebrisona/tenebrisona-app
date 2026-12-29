/** Pieces that more than one window has: who hears, what to whisper, and which investigation to open. */
import { fillSelect, icon, make, write } from './dom.mjs'
import { BOUTS, resolveTarget, whisperOf } from './logic.mjs'

export const boutOptions = (text) => BOUTS.map((kind) => ({ value: kind, label: text(`Bout.${kind}`) }))

/** Who of the open investigation is this actor, or undefined. */
export const personOf = (state, actor) => state?.investigators.find(({ externalId }) => externalId !== null && externalId === actor?.uuid)

/** How Tenebrisona finds this investigator: by the actor, and by the name when there is none. */
export const targetOfPerson = ({ externalId, characterName }) => resolveTarget({ externalId: externalId ?? undefined, characterName })

export const button = (content, onClick, attributes = {}) => {
  const node = make('button', { type: 'button', ...attributes }, ...[content].flat())
  node.addEventListener('click', onClick)
  return node
}

/** A choice of sound and the button that whispers it. `readTarget` gives who hears it. */
export function createWhisperPicker({ text, perform, readTarget }) {
  const select = make('select', { 'aria-label': text('Whisper.sound') })
  const send = button([icon('fa-ear-listen'), text('Whisper.send')], () => {
    const [kind, value] = select.value.split(':')
    void perform(whisperOf(readTarget(), kind === 'asset' ? { assetId: Number(value) } : { bout: value || undefined }))
  })
  return {
    node: make('div', { class: 'tenebrisona-controls tenebrisona-whisper' }, select, send),
    update(state, person) {
      const bouts = text('Whisper.bouts')
      const sounds = text('Whisper.sounds')
      fillSelect(select, [
        { value: 'bout:', label: text('Whisper.now') },
        ...boutOptions(text).map(({ value, label }) => ({ value: `bout:${value}`, label, group: bouts })),
        ...[...(state?.effects ?? []), ...(state?.loops ?? [])].map(({ id, title }) => ({ value: `asset:${id}`, label: title, group: sounds }))
      ])
      // Without a listener nothing would play, and nobody would know
      send.disabled = person?.hasWhisperListener !== true
      send.title = send.disabled ? text('Whisper.noListener') : ''
    }
  }
}

/** The button that starts a bout with the chosen kind, or ends the one of now. */
export function createBoutControl({ text, perform, readTarget }) {
  const kind = make('select', { 'aria-label': text('Hud.boutKind') })
  fillSelect(kind, [{ value: '', label: text('Hud.boutRandom') }, ...boutOptions(text)])
  const start = button([icon('fa-brain'), text('Hud.boutStart')], () => void perform({ type: 'sanity.bout', ...readTarget(), ...(kind.value && { kind: kind.value }) }))
  const end = button([icon('fa-check'), text('Hud.boutEnd')], () => void perform({ type: 'sanity.bout_end', ...readTarget() }))
  return {
    node: make('div', { class: 'tenebrisona-controls' }, kind, start, end),
    /** `canStart` may ask for more than an investigator without a bout. */
    update(person, canStart = person !== undefined && !person.isDead && person.phase !== 'permanent') {
      const isInBout = person?.phase === 'bout'
      const hadFocus = [start, end].includes(document.activeElement)
      kind.hidden = isInBout || !canStart
      start.hidden = kind.hidden
      end.hidden = !isInBout
      if (hadFocus) [start, end].find((node) => !node.hidden)?.focus()
    }
  }
}

/** The investigations of the app, to open one or to change to another. */
export function createInvestigationPicker({ text, perform }) {
  const select = make('select', { 'aria-label': text('Lobby.investigation') })
  const open = button([icon('fa-folder-open'), text('Lobby.open')], () => void perform({ type: 'investigation.open', id: Number(select.value) }))
  const empty = make('p', { class: 'tenebrisona-note' }, text('Lobby.empty'))
  const controls = make('div', { class: 'tenebrisona-controls' }, select, open)
  return {
    node: make('div', { class: 'tenebrisona-lobby' }, controls, empty),
    update(lobby, isConnected) {
      const list = lobby?.investigations ?? []
      fillSelect(select, list.map(({ id, title, type }) => ({ value: id, label: `${title} (${text(`Lobby.${type}`)})` })), select.value || lobby?.activeInvestigation?.id)
      controls.hidden = list.length === 0
      empty.hidden = !isConnected || lobby === null || list.length > 0
      select.disabled = !isConnected
      open.disabled = !isConnected
    }
  }
}

/** Whether a private sound reaches this player, in words and not only by the colour. */
export function createListenerSign(text) {
  const words = make('span')
  const node = make('span', { class: 'tenebrisona-ear' }, icon('fa-headphones'), words)
  return {
    node,
    update(person) {
      node.classList.toggle('is-ready', person?.hasWhisperListener === true)
      write(words, text(person?.hasWhisperListener ? 'Whisper.ready' : 'Whisper.waiting'))
    }
  }
}
