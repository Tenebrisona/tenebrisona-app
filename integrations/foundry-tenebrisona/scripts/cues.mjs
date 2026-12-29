/** `@Tenebrisona[scene:O Porão]{Descer}` in journals and in the chat becomes a button, only for the Keeper. */
import { icon, make } from './dom.mjs'
import { cueLabel, cuePattern, parseCue } from './logic.mjs'

const FEEDBACK_MS = 1500
const ICONS = {
  'scene.play': 'fa-masks-theater', 'mythos.level': 'fa-eye', 'mythos.vacuum': 'fa-volume-xmark',
  'chase.start': 'fa-person-running', 'chase.end': 'fa-flag-checkered', 'audio.stop_all': 'fa-stop',
  'effect.fire': 'fa-bolt', 'playlist.toggle': 'fa-list-music', 'loop.toggle': 'fa-repeat', 'scene.sting': 'fa-bolt', 'submix.dialogue': 'fa-comments'
}

function buttonOf(text, [, cue, label]) {
  // The players may read the same journal, and must not know what is about to happen
  if (!game.user?.isGM) return make('span', { class: 'tenebrisona-hidden' })
  const event = parseCue(cue)
  const words = cueLabel(label ?? cue)
  if (!event) return make('span', { class: 'tenebrisona-cue is-broken', title: text('Cue.broken') }, icon('fa-triangle-exclamation'), words)
  return make('button', { type: 'button', class: 'tenebrisona-cue', 'data-tenebrisona': cue, title: `Tenebrisona: ${cue}` }, icon(ICONS[event.type]), words)
}

/** Call it before the first page is built. */
export function registerCues(text) {
  CONFIG.TextEditor?.enrichers?.push({ id: 'tenebrisona', pattern: cuePattern(), enricher: (match) => buttonOf(text, match) })
}

/** Players write in the chat too, and must not get the Keeper to press a button of theirs. */
function isFromKeeper(button) {
  const id = button.closest('[data-message-id]')?.dataset.messageId
  if (id === undefined) return true
  const message = game.messages?.get(id)
  return (message?.author ?? message?.user)?.isGM === true
}

/**
 * One listener for all: Foundry writes the buttons again as text, and a listener of their own would be lost. `perform`
 * resolves to whether Tenebrisona took the event.
 */
export function listenToCues(perform, text) {
  document.addEventListener('click', (click) => {
    const button = click.target?.closest?.('button[data-tenebrisona]')
    const event = button && game.user.isGM && parseCue(button.dataset.tenebrisona)
    if (!event) return
    click.preventDefault()
    click.stopPropagation()
    if (!isFromKeeper(button)) return void ui.notifications.warn(text('Cue.notKeeper'))
    button.classList.remove('is-done', 'is-failed')
    button.classList.add('is-sending')
    void perform(event).then((isDone) => {
      button.classList.remove('is-sending')
      button.classList.add(isDone ? 'is-done' : 'is-failed')
      setTimeout(() => button.classList.remove('is-done', 'is-failed'), FEEDBACK_MS)
    })
  }, { capture: true })
}
