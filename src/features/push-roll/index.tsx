import { useRef, useState } from 'react'
import type { KeyboardEvent, PointerEvent } from 'react'
import { PiArrowDownBold, PiArrowUpBold, PiXBold } from 'react-icons/pi'
import { useMythosStore } from '../../state/mythos.store'
import type { PushResult } from '../../state/mythos-rules'
import { useShortcutsStore } from '../../state/shortcuts.store'
import { keyLabel, SESSION_SHORTCUTS } from '../../shared/shortcuts'
import { useHeldKey, useHotkeys } from '../../shared/ui/use-hotkeys'
import { t } from '../../shared/i18n'
import { useLocale } from '../../shared/i18n/use-locale'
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
 * With the shortcuts on Alt, Alt+R starts the hold and Alt may be let go.
 */
export default function PushRoll() {
  useLocale()
  const isPushing = useMythosStore((s) => s.isPushing)
  const dispatch = useMythosStore((s) => s.dispatch)
  const [aim, setAim] = useState<PushResult | null>(null)
  const startY = useRef<number | null>(null)
  const section = useRef<HTMLElement>(null)
  const holdButton = useRef<HTMLButtonElement>(null)
  const shortcuts = useShortcutsStore((s) => s.mode)
  const holdKey = keyLabel(HOLD_KEY, shortcuts)
  // R is already down when they answer, so Alt is not asked of them
  const answerMode = shortcuts === 'alt' ? 'on' : shortcuts
  const successKey = keyLabel(SUCCESS_KEY, answerMode)
  const failKey = keyLabel(FAIL_KEY, answerMode)

  const finish = (result: PushResult | null) => {
    startY.current = null
    setAim(null)
    // The button that answered is about to be off, and would take the focus with it
    if (section.current?.contains(document.activeElement)) holdButton.current?.focus()
    dispatch({ type: 'push_ended', result })
  }

  const isKeyHeld = useHeldKey(HOLD_KEY.toLowerCase(), shortcuts, () => dispatch({ type: 'push_started' }))
  const answerWithKey = (result: PushResult) => {
    if (isPushing && isKeyHeld()) finish(result)
  }
  useHotkeys({
    [SUCCESS_KEY.toLowerCase()]: () => answerWithKey('success'),
    [FAIL_KEY.toLowerCase()]: () => answerWithKey('fail')
  }, shortcuts, { altOptional: true })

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
    <section ref={section} className={`push-roll ${isPushing ? 'is-held' : ''}`} aria-label={t('mythos.pushRoll')}>
      <button
        type="button"
        className="push-answer is-success"
        data-aim={aim === 'success'}
        disabled={!isPushing}
        title={successKey && t('mythos.orKey', { key: successKey, hold: HOLD_KEY })}
        onClick={() => finish('success')}
      >
        <PiArrowUpBold aria-hidden="true" /> {t('mythos.success')} {successKey && <kbd aria-hidden="true">{successKey}</kbd>}
      </button>
      <button
        type="button"
        ref={holdButton}
        className="push-hold"
        aria-pressed={isPushing}
        aria-keyshortcuts={holdKey}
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
        <span className="push-title">{t('mythos.pushRoll')}</span>{' '}
        <span className="push-help">
          {isPushing
            ? <>{t('mythos.release')} <PiArrowUpBold aria-label={t('mythos.up')} /> {t('mythos.or')} <PiArrowDownBold aria-label={t('mythos.down')} /></>
            : holdKey ? <>{t('mythos.holdOr')} <kbd>{holdKey}</kbd></> : t('mythos.hold')}
        </span>
      </button>
      <button
        type="button"
        className="push-cancel is-icon"
        aria-label={t('mythos.giveUp')}
        title={t('mythos.giveUp')}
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
        title={failKey && t('mythos.orKey', { key: failKey, hold: HOLD_KEY })}
        onClick={() => finish('fail')}
      >
        <PiArrowDownBold aria-hidden="true" /> {t('mythos.fail')} {failKey && <kbd aria-hidden="true">{failKey}</kbd>}
      </button>
    </section>
  )
}
