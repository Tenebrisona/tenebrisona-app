/**
 * The page of the investigator, in the phone. Like the client, it goes as source: it uses nothing from
 * outside itself but the browser, and knows no rule. What the app allows comes with the sheet.
 */
import type { Book } from './whisper-book.js'
import type { createOmens as CreateOmens, Outlines } from './whisper-omens.js'
import type { PhoneAct, PhoneSheet } from '../../src/shared/types/whisper.types.js'
import type { tome as Tome } from '../../src/shared/i18n/pt-BR/tome.js'

export type TomeTexts = Record<keyof typeof Tome, string>
type Sheet = Omit<PhoneSheet, 'investigatorId'>

export interface TomePage {
  /** The cover opens at the first call. */
  open: () => void
  /** The link is over. */
  close: () => void
  showSheet: (sheet: Sheet | null) => void
  showLetter: (id: string, text: string) => void
  answer: (id: string, isAccepted: boolean) => void
  /** No answer will come any more. */
  drop: () => void
}

export function createTomePage(texts: TomeTexts, say: (message: object) => boolean, createOmens: typeof CreateOmens, shaders: readonly string[], figures: Outlines, book: Book): TomePage {
  const ERASED_KEY = 'tenebrisona.erased'
  const TICKS = 99
  const SVG = 'http://www.w3.org/2000/svg'
  const root = document.documentElement
  const byId = <T extends HTMLElement>(id: string) => document.getElementById(id) as T
  const page = byId('page')
  const dial = byId('dial')
  const mind = byId('mind')
  const deed = byId('deed')
  const word = byId('word')
  const letter = byId('letter')
  const write = byId<HTMLFormElement>('write')
  const field = byId<HTMLTextAreaElement>('message')
  const note = byId('note')

  let sheet: Sheet | null = null
  /** Losing or regaining, while the player chooses how much. */
  let choice: { sign: 1 | -1; amount: number } | null = null
  /** The player said that the roll failed, and has to say that it is the end. */
  let isEnding = false
  let waiting: { id: string; kind: PhoneAct['kind'] } | null = null
  let shownLetter = ''
  let acts = 0

  const fill = (text: string, values: Record<string, string | number>) =>
    text.replace(/\{(\w+)\}/g, (_, name: string) => String(values[name]))
  const count = (one: string, other: string, n: number) => fill(n === 1 ? one : other, { count: n })
  const buzz = (pattern: number[]) => {
    if ('vibrate' in navigator) navigator.vibrate(pattern)
  }
  const omens = createOmens(shaders, figures, buzz)
  const make = <K extends keyof HTMLElementTagNameMap>(tag: K, text: string, className = '') => {
    const element = document.createElement(tag)
    element.textContent = text
    element.className = className
    return element
  }

  /** One mark for each point that a mind can have, as in a clock that only goes back. */
  const drawTicks = (svg: Element, inner: number, outer: number) =>
    Array.from({ length: TICKS }, (_, i) => {
      const line = document.createElementNS(SVG, 'line')
      const angle = ((i + 0.5) / TICKS) * 2 * Math.PI
      const length = (i + 1) % 10 === 0 ? outer + 4 : outer
      line.setAttribute('x1', String(100 + inner * Math.sin(angle)))
      line.setAttribute('y1', String(100 - inner * Math.cos(angle)))
      line.setAttribute('x2', String(100 + length * Math.sin(angle)))
      line.setAttribute('y2', String(100 - length * Math.cos(angle)))
      svg.append(line)
      return line
    })
  drawTicks(byId('emblem').querySelector('svg')!, 84, 94)
  const ticks = drawTicks(dial.querySelector('svg')!, 82, 94)

  const drawDial = () => {
    dial.hidden = !sheet
    if (!sheet) return
    const { sanity, maxSanity } = sheet
    const next = choice ? Math.min(maxSanity, Math.max(0, sanity + choice.sign * choice.amount)) : sanity
    ticks.forEach((tick, i) => {
      const point = i + 1
      const mark = point > maxSanity ? 'is-locked' : point > next && point <= sanity ? 'is-doomed'
        : point > sanity && point <= next ? 'is-hoped' : point > sanity ? 'is-lost' : ''
      tick.setAttribute('class', mark)
    })
    byId('sanity').textContent = String(sanity)
    byId('sanity-max').textContent = fill(texts.max, { max: maxSanity })
    byId('dial-label').textContent = fill(texts.sanityOf, { sanity, max: maxSanity })
  }

  /** The heart of who is dying, in the page and in the hand. Null is any other heart. */
  let bpm: number | null = null
  let pulse = 0
  const beat = (next: number | null) => {
    if (next === bpm) return
    bpm = next
    clearTimeout(pulse)
    if (next === null) return
    const period = 60_000 / next
    root.style.setProperty('--beat', `${period}ms`)
    const strike = () => {
      buzz([45, 110, 30])
      pulse = window.setTimeout(strike, period)
    }
    strike()
  }

  /** What the page says of the mind: a line, and what comes with it. */
  const describe = ({ isDead, vital, phase, bout, insanity, threshold, canEdit }: Sheet): [string, ...(string | undefined)[]] => {
    if (isDead) return [texts.dead]
    if (vital?.isDying) return [texts.dying, vital.heldRounds > 0 ? count(texts.held_one, texts.held_other, vital.heldRounds) : texts.dyingHint]
    switch (phase) {
      case 'permanent': return [texts.permanent]
      case 'int_check': return [texts.intCheck, canEdit ? texts.intHint : undefined]
      case 'bout_due': return [texts.boutDue]
      case 'bout': return bout ? [bout.label, bout.line, count(texts.boutRounds_one, texts.boutRounds_other, bout.rounds)] : [texts.boutDue]
      case 'latent': return [texts[threshold], vital ? texts.stable : insanity ? texts[insanity] : undefined]
      case 'sane': return [texts[threshold], vital ? texts.stable : undefined]
    }
  }
  const drawMind = () => {
    const [line, ...more] = sheet ? describe(sheet) : [texts.blank]
    const lines = more.filter((text) => text !== undefined)
    const isOver = !sheet || sheet.isDead || sheet.phase === 'permanent'
    const isBout = sheet?.phase === 'bout' || sheet?.phase === 'bout_due'
    if (mind.textContent !== line + lines.join('')) {
      mind.replaceChildren(line)
      mind.append(...lines.map((text) => make('small', text)))
    }
    const isDying = sheet?.vital?.isDying === true && !isOver
    page.dataset.tone = isDying ? 'dying' : isOver ? 'over' : isBout ? 'bout' : 'plain'
    omens.show(page.dataset.tone === 'bout' && sheet?.bout ? sheet.bout.omen : null)
    if (note.textContent === texts.writeHint || note.textContent === texts.writeDoubt) note.textContent = promise()
    root.dataset.mood = !sheet ? 'normal' : isDying || isBout || sheet.isDead || sheet.phase === 'permanent' || sheet.threshold === 'abyss' ? 'night' : sheet.threshold
    beat(isDying && sheet?.vital ? sheet.vital.bpm : null)
    const player = byId('player')
    player.hidden = !sheet
    if (sheet) player.textContent = fill(texts.player, { name: sheet.playerName })
  }

  /** While they look at the page, the promise that nobody else reads is not so sure. */
  const promise = () => (sheet?.phase === 'bout' && sheet.bout?.omen === 4 ? texts.writeDoubt : texts.writeHint)

  const act = (value: PhoneAct) => {
    if (waiting) return
    const id = `${Date.now().toString(36)}-${++acts}`
    word.textContent = ''
    note.textContent = promise()
    if (!say({ type: 'act', id, act: value })) return fail(value.kind)
    waiting = { id, kind: value.kind }
    draw()
  }
  const fail = (kind: PhoneAct['kind']) => {
    const place = kind === 'letter' ? note : word
    place.textContent = texts.notSent
  }

  const addButton = (text: string, className: string, onClick: () => void, isOff = false) => {
    const button = make('button', text, className)
    button.type = 'button'
    button.disabled = isOff || waiting !== null
    button.addEventListener('click', onClick)
    deed.append(button)
    return button
  }
  const choose = (next: typeof choice) => {
    choice = next
    word.textContent = ''
    draw()
    deed.querySelector<HTMLElement>('.is-first')?.focus({ preventScroll: true })
  }
  const drawStepper = (now: NonNullable<typeof choice>, { sanity, maxSanity }: Sheet) => {
    const isLoss = now.sign < 0
    const most = isLoss ? sanity : maxSanity - sanity
    const total = make('output', String(now.amount))
    const row = make('div', '', 'stepper')
    const confirm = make('button', '', `is-wide ${isLoss ? 'is-blood' : 'is-seal'}`)
    const buttons = [-1, 1].map((step) => {
      const button = make('button', step < 0 ? '−' : '+', step > 0 ? 'is-first' : '')
      button.setAttribute('aria-label', step < 0 ? texts.fewer : texts.more)
      button.addEventListener('click', () => {
        now.amount = Math.min(most, Math.max(1, now.amount + step))
        buzz([8])
        update()
      })
      return button
    })
    const update = () => {
      total.textContent = String(now.amount)
      confirm.textContent = isLoss ? count(texts.lose_one, texts.lose_other, now.amount) : count(texts.gain_one, texts.gain_other, now.amount)
      drawDial()
    }
    total.setAttribute('aria-live', 'polite')
    for (const button of [...buttons, confirm]) {
      button.type = 'button'
      button.disabled = waiting !== null
    }
    confirm.addEventListener('click', () => act({ kind: 'sanity', change: now.sign * now.amount }))
    row.append(buttons[0], total, buttons[1])
    deed.append(make('p', isLoss ? texts.howManyLost : texts.howManyGained), row, confirm)
    addButton(texts.back, 'is-wide', () => choose(null))
    update()
  }
  const drawCon = (isDying: boolean) => {
    if (isEnding) {
      deed.append(make('p', texts.isEnd))
      addButton(texts.end, 'is-wide is-blood', () => act({ kind: 'con_check', passed: false }))
      addButton(texts.back, 'is-wide is-first', () => {
        isEnding = false
        choose(null)
      })
      return
    }
    if (isDying) addButton(texts.conPassed, 'is-first', () => act({ kind: 'con_check', passed: true }))
    addButton(texts.conFailed, isDying ? '' : 'is-wide', () => {
      if (!isDying) return act({ kind: 'con_check', passed: false })
      isEnding = true
      choose(null)
    })
  }
  const drawDeed = () => {
    deed.replaceChildren()
    deed.hidden = !sheet?.canEdit || sheet.phase === 'permanent'
    if (!sheet?.vital?.isDying) isEnding = false
    if (!sheet || deed.hidden) return
    if (sheet.vital?.isDying) return drawCon(true)
    if (choice && (choice.sign < 0 ? sheet.canLose : sheet.canGain)) return drawStepper(choice, sheet)
    choice = null
    if (sheet.vital) drawCon(false)
    if (sheet.phase === 'int_check') {
      addButton(texts.intPassed, 'is-first', () => act({ kind: 'int_check', passed: true }))
      addButton(texts.intFailed, '', () => act({ kind: 'int_check', passed: false }))
    }
    addButton(texts.lost, sheet.phase === 'int_check' ? '' : 'is-first', () => choose({ sign: -1, amount: 1 }), !sheet.canLose)
    addButton(texts.gained, '', () => choose({ sign: 1, amount: 1 }), !sheet.canGain)
  }

  const draw = () => {
    const focused = deed.contains(document.activeElement)
    drawMind()
    drawDeed()
    drawDial()
    const send = write.querySelector('button')!
    write.hidden = !sheet?.canWrite
    send.disabled = waiting !== null
    // The buttons are new ones: whoever was at one goes on from the page
    if (focused && !deed.contains(document.activeElement)) page.focus({ preventScroll: true })
  }

  const readErased = () => {
    try {
      return sessionStorage.getItem(ERASED_KEY)
    } catch {
      return null
    }
  }
  byId('erase').addEventListener('click', () => {
    letter.classList.add('is-fading')
    page.focus({ preventScroll: true })
    const erased = shownLetter
    try {
      sessionStorage.setItem(ERASED_KEY, erased)
    } catch {
      // It only comes back with the page
    }
    setTimeout(() => {
      if (shownLetter === erased) letter.hidden = true
    }, 600)
  })
  write.addEventListener('submit', (event) => {
    event.preventDefault()
    const text = field.value.trim()
    if (text) act({ kind: 'letter', text })
  })
  field.addEventListener('input', () => { note.textContent = promise() })

  draw()
  return {
    open: () => {
      if (root.dataset.opened !== undefined) return
      root.dataset.opened = ''
      book.open()
    },
    close: () => {
      if (root.dataset.opened === undefined) return
      delete root.dataset.opened
      book.close()
    },
    showSheet: (next) => {
      const before = sheet
      sheet = next
      if (before && next && next.sanity < before.sanity) {
        dial.classList.remove('is-struck')
        // Read, so that the same animation starts again
        void dial.offsetWidth
        dial.classList.add('is-struck')
        buzz([90])
      }
      if (before && next?.isDead && !before.isDead) buzz([1200])
      // What was being chosen was about the number from before
      if (before && next && before.sanity !== next.sanity) choice = null
      draw()
    },
    showLetter: (id, text) => {
      if (id === shownLetter || id === readErased()) return
      shownLetter = id
      letter.classList.remove('is-fading')
      byId('letter-text').replaceChildren(...text.split(' ').flatMap((part, i) => {
        const inked = make('span', part)
        inked.style.animationDelay = `${0.5 + i * 0.16}s`
        return [inked, ' ']
      }))
      letter.hidden = false
      letter.scrollIntoView({ block: 'nearest' })
      buzz([40, 90, 40])
    },
    answer: (id, isAccepted) => {
      if (waiting?.id !== id) return
      const { kind } = waiting
      waiting = null
      if (kind === 'letter') {
        note.textContent = isAccepted ? texts.sent : texts.notSent
        if (isAccepted) field.value = ''
      } else {
        choice = null
        word.textContent = isAccepted ? '' : texts.refused
      }
      draw()
    },
    drop: () => {
      if (!waiting) return
      const { kind } = waiting
      waiting = null
      fail(kind)
      draw()
    }
  }
}
