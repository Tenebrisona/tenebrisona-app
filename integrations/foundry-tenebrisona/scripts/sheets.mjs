/** Tenebrisona in the sheets and in the Sanity cards of CoC7, only for the Keeper. */
import { fillSelect, icon, make, write } from './dom.mjs'
import { baseActorOf, boutKindOf, boutOf, investigatorOf, isCharacter, isInvestigator, resolveTarget, syncOf } from './logic.mjs'
import { boutOptions, button, createBoutControl, createWhisperPicker, personOf } from './parts.mjs'

/** What is on the screen and follows the session, until Foundry takes it away. */
function createSet() {
  const parts = new Set()
  return {
    add(part) {
      part.update()
      parts.add(part)
    },
    refresh() {
      for (const part of parts) {
        if (part.node.isConnected) part.update()
        else parts.delete(part)
      }
    }
  }
}

function createSeal({ text, perform, readState, isConnected, openCast }, sheetActor, actor) {
  const readTarget = () => resolveTarget(actor)
  const words = make('span')
  const menu = make('div', { class: 'tenebrisona-menu tenebrisona-panel', hidden: true })
  let listeners = null
  const close = () => {
    listeners?.abort()
    listeners = null
    menu.hidden = true
    node.setAttribute('aria-expanded', 'false')
  }
  const open = () => {
    menu.hidden = false
    node.setAttribute('aria-expanded', 'true')
    listeners = new AbortController()
    // Before Foundry, which closes the whole sheet with Escape
    const options = { capture: true, signal: listeners.signal }
    document.addEventListener('pointerdown', ({ target }) => {
      if (!menu.contains(target) && !node.contains(target)) close()
    }, options)
    document.addEventListener('keydown', (event) => {
      // The sheet was closed with the menu open
      if (!menu.isConnected) return close()
      if (event.key !== 'Escape') return
      event.preventDefault()
      event.stopPropagation()
      close()
      node.focus()
    }, options)
    ;[...menu.querySelectorAll('button, select')].find((control) => !control.disabled && !control.closest('[hidden]'))?.focus()
  }
  const node = button([icon('fa-masks-theater'), words], () => (menu.hidden ? open() : close()), { class: 'header-control tenebrisona-seal', 'aria-expanded': 'false' })
  const whisper = createWhisperPicker({ text, perform, readTarget })
  const bout = createBoutControl({ text, perform, readTarget })
  const sync = button([icon('fa-rotate'), text('Sheet.sync')], () => {
    // The values of this sheet, which may be the one of a token, for the investigator that it is about
    void perform({ ...syncOf(sheetActor), ...readTarget() })
  })
  const cast = button([icon('fa-users'), text('Hud.openCast')], () => void openCast())
  const note = make('p', { class: 'tenebrisona-note' })
  menu.append(note, whisper.node, bout.node, sync, cast)
  return {
    node,
    menu,
    update() {
      const state = readState()
      const isIn = isInvestigator(actor)
      const person = isIn ? personOf(state, actor) : undefined
      const key = !isIn ? 'out' : person ? (person.hasWhisperListener ? 'ready' : 'linked') : state ? 'stranger' : isConnected() ? 'noSession' : 'off'
      write(words, text(`Sheet.${key}`))
      node.classList.toggle('is-live', person !== undefined)
      write(note, person ? `${person.characterName}: ${text(`Phase.${person.phase}`)}` : text(isIn ? 'Sheet.strangerHint' : 'Sheet.outHint'))
      cast.hidden = person !== undefined
      for (const part of [whisper.node, bout.node, sync]) part.hidden = !person
      whisper.update(state, person)
      bout.update(person)
    }
  }
}

function createCardSeal({ text, perform, readState, receipts }, message, actor) {
  const load = message.flags.CoC7.load
  const readTarget = () => resolveTarget(actor)
  const lines = make('p', { role: 'status' })
  const kind = make('select', { 'aria-label': text('Hud.boutKind') })
  const own = boutKindOf(load.boutResult)
  fillSelect(kind, [...(own ? [] : [{ value: '', label: text('Hud.boutRandom') }]), ...boutOptions(text)], own ?? '')
  const again = button([icon('fa-rotate-right'), text('Card.resend')], async () => {
    const { rounds } = boutOf(load)
    if (await perform({ type: 'sanity.bout', ...readTarget(), ...(kind.value && { kind: kind.value }), ...(rounds && { rounds }) })) {
      receipts.bout(message.id)
      update()
    }
  })
  const whisper = createWhisperPicker({ text, perform, readTarget })
  const actions = make('div', {}, make('div', { class: 'tenebrisona-controls' }, kind, again), whisper.node)
  const node = make('div', { class: 'tenebrisona-card tenebrisona-panel' }, lines, actions)
  const hasBout = load.boutOfMadnessResolved === true
  const hasLoss = load.sanLossApplied === true && Number(load.sanLossFinal) > 0
  function update() {
    const state = readState()
    const person = personOf(state, actor)
    write(lines, [
      hasLoss && text(receipts.has(message.id, 'loss') ? 'Card.lossSent' : 'Card.lossUnknown'),
      hasBout && text(receipts.has(message.id, 'bout') ? 'Card.boutSent' : 'Card.boutUnknown')
    ].filter(Boolean).join(' · '))
    actions.hidden = !hasBout || !person
    whisper.update(state, person)
  }
  return { node, update, isEmpty: !hasLoss && !hasBout }
}

/** `context` has `text`, `perform`, `readState`, `isConnected`, `findActor` and `receipts`. */
export function createSheetParts(context) {
  const seals = createSet()
  const refresh = () => seals.refresh()
  return {
    refresh,
    addToSheet(app, element) {
      const root = element?.querySelector ? element : element?.[0]
      const header = root?.querySelector('.window-header')
      const sheetActor = app.document ?? app.actor
      const actor = baseActorOf(sheetActor)
      if (!game.user?.isGM || !header || !isCharacter(actor) || root.querySelector('.tenebrisona-seal')) return
      const seal = createSeal(context, sheetActor, actor)
      const place = header.querySelector('button.header-control')
      if (place) place.before(seal.node)
      else header.append(seal.node)
      header.after(seal.menu)
      seals.add(seal)
    },
    addToCard(message, element) {
      const root = element?.querySelector ? element : element?.[0]
      const load = message?.flags?.CoC7?.load
      if (!game.user?.isGM || !root || load?.as !== 'CoC7SanCheckCard' || root.querySelector('.tenebrisona-card')) return
      const actor = investigatorOf(context.findActor(load.actorUuid))
      if (!actor) return
      const seal = createCardSeal(context, message, actor)
      if (seal.isEmpty) return
      ;(root.querySelector('.message-content') ?? root).append(seal.node)
      seals.add(seal)
    }
  }
}
