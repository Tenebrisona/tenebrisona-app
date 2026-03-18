import { useRef, useState } from 'react'
import type { PointerEvent } from 'react'
import { useMythosStore } from '../../state/mythos.store'
import type { PushResult } from '../../state/mythos-rules'
import './push-roll.css'

/** How far the pointer must go, up or down, for the release to be an answer. */
const DECIDE_PX = 36

function directionOf(distance: number): PushResult | null {
  if (distance <= -DECIDE_PX) return 'success'
  return distance >= DECIDE_PX ? 'fail' : null
}

/**
 * PushRoll — Forçar a Rolagem. Hold it while the dice roll, then let go upwards
 * for a success or downwards for a failure. Letting go in place keeps the
 * suspense, and buttons give the answer: that is also how the keyboard works.
 */
export default function PushRoll() {
  const isPushing = useMythosStore((s) => s.isPushing)
  const dispatch = useMythosStore((s) => s.dispatch)
  const [aim, setAim] = useState<PushResult | null>(null)
  const startY = useRef<number | null>(null)
  const holdButton = useRef<HTMLButtonElement>(null)

  const finish = (result: PushResult | null) => {
    startY.current = null
    setAim(null)
    // The button that answered is about to go away, and would take the focus with it
    holdButton.current?.focus()
    dispatch({ type: 'push_ended', result })
  }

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

  return (
    <section className={`push-roll ${isPushing ? 'is-held' : ''}`} aria-label="Forçar a Rolagem">
      <button
        type="button"
        className="push-answer is-success"
        data-aim={aim === 'success'}
        disabled={!isPushing}
        onClick={() => finish('success')}
      >
        Sucesso
      </button>
      <button
        type="button"
        ref={holdButton}
        className="push-hold"
        aria-pressed={isPushing}
        onPointerDown={press}
        onPointerMove={(e) => {
          if (startY.current !== null) setAim(directionOf(e.clientY - startY.current))
        }}
        onPointerUp={release}
        onPointerCancel={() => {
          startY.current = null
          setAim(null)
        }}
        // Only the keyboard: with the pointer, `detail` counts the clicks
        onClick={(e) => {
          if (e.detail === 0) dispatch(isPushing ? { type: 'push_ended', result: null } : { type: 'push_started' })
        }}
      >
        <span className="push-title">Forçar a Rolagem</span>
        <span className="push-help">{isPushing ? 'solte para cima ou para baixo' : 'segure enquanto os dados rolam'}</span>
      </button>
      <button
        type="button"
        className="push-answer is-fail"
        data-aim={aim === 'fail'}
        disabled={!isPushing}
        onClick={() => finish('fail')}
      >
        Falha
      </button>
      {isPushing && (
        <button type="button" className="push-cancel" onClick={() => finish(null)}>Desistir da rolagem</button>
      )}
    </section>
  )
}
