import { useRef, useState } from 'react'
import type { KeyboardEvent, PointerEvent } from 'react'
import { PiArrowDownBold, PiArrowUpBold, PiXBold } from 'react-icons/pi'
import { useMythosStore } from '../../state/mythos.store'
import type { PushResult } from '../../state/mythos-rules'
import { SESSION_SHORTCUTS } from '../../shared/shortcuts'
import { useHeldKey, useHotkeys } from '../../shared/ui/use-hotkeys'
import './push-roll.css'

/** How far the pointer must go, up or down, for the release to be an answer. */
const DECIDE_PX = 36
const HOLD_KEY = SESSION_SHORTCUTS.push.keys[0]
const SUCCESS_KEY = SESSION_SHORTCUTS.pushSuccess.keys[0]
const FAIL_KEY = SESSION_SHORTCUTS.pushFail.keys[0]

function directionOf(distance: number): PushResult | null {
  if (distance <= -DECIDE_PX) return 'success'
  return distance >= DECIDE_PX ? 'fail' : null
}

/**
 * PushRoll — Forçar a Rolagem. Hold it, or R, while the dice roll. Then let go
 * upwards for a success or downwards for a failure, or press S or F with R still
 * down. Letting go without an answer keeps the suspense, and the buttons end it.
 */
export default function PushRoll() {
  const isPushing = useMythosStore((s) => s.isPushing)
  const dispatch = useMythosStore((s) => s.dispatch)
  const [aim, setAim] = useState<PushResult | null>(null)
  const startY = useRef<number | null>(null)
  const section = useRef<HTMLElement>(null)
  const holdButton = useRef<HTMLButtonElement>(null)

  const finish = (result: PushResult | null) => {
    startY.current = null
    setAim(null)
    // The button that answered is about to be off, and would take the focus with it
    if (section.current?.contains(document.activeElement)) holdButton.current?.focus()
    dispatch({ type: 'push_ended', result })
  }

  const isKeyHeld = useHeldKey(HOLD_KEY.toLowerCase(), () => dispatch({ type: 'push_started' }))
  const answerWithKey = (result: PushResult) => {
    if (isPushing && isKeyHeld()) finish(result)
  }
  useHotkeys({
    [SUCCESS_KEY.toLowerCase()]: () => answerWithKey('success'),
    [FAIL_KEY.toLowerCase()]: () => answerWithKey('fail')
  })

  const press = (e: PointerEvent<HTMLButtonElement>) => {
    if (e.button !== 0) return
    e.currentTarget.setPointerCapture(e.pointerId)
    startY.current = e.clientY
    dispatch({ type: 'push_started' })
  }

  const release = (e: PointerEvent<HTMLButtonElement>) => {
    if (startY.current === null) return
    const result = directionOf(e.clientY - startY.current)
    startY.current = null
    setAim(null)
    if (result) finish(result)
  }

  const toggle = () => dispatch(isPushing ? { type: 'push_ended', result: null } : { type: 'push_started' })
  /** On the way down, like the pointer and R: a held key repeats, and each repeat would be a click. */
  const pressKey = (e: KeyboardEvent<HTMLButtonElement>) => {
    if (e.key !== 'Enter' && e.key !== ' ') return
    e.preventDefault()
    if (!e.repeat) toggle()
  }

  return (
    <section ref={section} className={`push-roll ${isPushing ? 'is-held' : ''}`} aria-label="Forçar a Rolagem">
      <button
        type="button"
        className="push-answer is-success"
        data-aim={aim === 'success'}
        disabled={!isPushing}
        title={`Ou ${SUCCESS_KEY}, com ${HOLD_KEY} segurado`}
        onClick={() => finish('success')}
      >
        <PiArrowUpBold aria-hidden="true" /> Sucesso <kbd aria-hidden="true">{SUCCESS_KEY}</kbd>
      </button>
      <button
        type="button"
        ref={holdButton}
        className="push-hold"
        aria-pressed={isPushing}
        aria-keyshortcuts={HOLD_KEY}
        onPointerDown={press}
        onPointerMove={(e) => {
          if (startY.current !== null) setAim(directionOf(e.clientY - startY.current))
        }}
        onPointerUp={release}
        onPointerCancel={() => {
          startY.current = null
          setAim(null)
        }}
        onKeyDown={pressKey}
        // Only a screen reader: with the pointer, `detail` counts the clicks
        onClick={(e) => {
          if (e.detail === 0) toggle()
        }}
      >
        <span className="push-title">Forçar a Rolagem</span>{' '}
        <span className="push-help">
          {isPushing ? <>solte <PiArrowUpBold aria-label="para cima" /> ou <PiArrowDownBold aria-label="para baixo" /></> : <>segure, ou <kbd>{HOLD_KEY}</kbd></>}
        </span>
      </button>
      <button
        type="button"
        className="push-cancel is-icon"
        aria-label="Desistir da rolagem"
        title="Desistir da rolagem"
        disabled={!isPushing}
        onClick={() => finish(null)}
      >
        <PiXBold aria-hidden="true" />
      </button>
      <button
        type="button"
        className="push-answer is-fail"
        data-aim={aim === 'fail'}
        disabled={!isPushing}
        title={`Ou ${FAIL_KEY}, com ${HOLD_KEY} segurado`}
        onClick={() => finish('fail')}
      >
        <PiArrowDownBold aria-hidden="true" /> Falha <kbd aria-hidden="true">{FAIL_KEY}</kbd>
      </button>
    </section>
  )
}
