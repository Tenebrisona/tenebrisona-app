import { useRef, useState } from 'react'
import type { MouseEvent } from 'react'
import { PiHeartbeatFill } from 'react-icons/pi'
import { useInvestigatorsStore } from '../../state/investigators.store'
import { t } from '../../shared/i18n'
import { useLocale } from '../../shared/i18n/use-locale'
import type { Investigator } from '../../shared/types/investigation.types'
import type { VitalEvent } from '../../shared/types/vital.types'
import './vital.css'

type VitalProps = { investigator: Investigator }

/** The way to the edge, and back when it was a mistake. Only the icon, so that no line grows: the tip says the rest. */
export function VitalToggle({ investigator: { id, character_name: name, vital }, isOff = false }: VitalProps & { isOff?: boolean }) {
  useLocale()
  const dispatch = useInvestigatorsStore((s) => s.dispatchVital)
  const isWell = vital === 'well'
  const label = t(isWell ? 'vital.fallNamed' : 'vital.clearNamed', { name })
  return (
    <button
      type="button"
      className={`vital-toggle is-icon ${isWell ? '' : 'is-at-edge'}`}
      aria-label={label}
      title={label}
      disabled={isOff}
      // A double click would bring back who had just fallen
      onClick={(e) => {
        if (e.detail <= 1) dispatch(id, { type: isWell ? 'fell' : 'cleared' })
      }}
    >
      <PiHeartbeatFill aria-hidden="true" />
    </button>
  )
}

/** The rolls of who is dying or was stabilized. Nothing for the others. */
export function VitalRolls({ investigator: { id, character_name: name, vital } }: VitalProps) {
  useLocale()
  const dispatch = useInvestigatorsStore((s) => s.dispatchVital)
  const [isConfirming, setIsConfirming] = useState(false)
  const box = useRef<HTMLDivElement>(null)
  if (vital === 'well') return null
  const isDying = vital === 'dying'

  const decide = (e: MouseEvent, event: VitalEvent) => {
    // Each click is one round
    if (e.detail > 1) return
    setIsConfirming(false)
    dispatch(id, event)
    if (event.type !== 'con_passed') box.current?.focus()
  }

  return (
    <div ref={box} className="vital-rolls" role="group" aria-label={t('vital.group', { name })} tabIndex={-1}>
      <button type="button" disabled={!isDying} onClick={(e) => decide(e, { type: 'con_passed' })}>{t('vital.conPassed')}</button>
      {isDying && isConfirming ? (
        <button type="button" className="is-danger" onBlur={() => setIsConfirming(false)} autoFocus onClick={(e) => decide(e, { type: 'con_failed' })}>{t('vital.confirmDeath')}</button>
      ) : (
        <button type="button" onClick={(e) => (isDying ? setIsConfirming(true) : decide(e, { type: 'con_failed' }))}>{t('vital.conFailed')}</button>
      )}
      <button type="button" className="is-wide" title={t(isDying ? 'vital.dyingHint' : 'vital.stableHint')} onClick={(e) => decide(e, { type: isDying ? 'first_aid' : 'medicine' })}>
        {t(isDying ? 'vital.firstAid' : 'vital.medicine')}
      </button>
    </div>
  )
}
