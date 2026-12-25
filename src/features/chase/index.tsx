import { useRef, useState } from 'react'
import type { MouseEvent } from 'react'
import { PiArrowDownBold, PiArrowUpBold, PiCheckBold, PiWarningFill, PiXBold } from 'react-icons/pi'
import type { SessionMode } from '../../state/audio.store'
import { canMove, dangerOf } from '../../state/chase-rules'
import { useChaseStore } from '../../state/chase.store'
import { useShortcutsStore } from '../../state/shortcuts.store'
import { keyLabel, SESSION_SHORTCUTS } from '../../shared/shortcuts'
import type { SessionShortcut } from '../../shared/shortcuts'
import { CHASE_DISTANCES, CHASE_ROLES, CHASE_STYLES } from '../../shared/types/chase.types'
import type { ChaseRole, ChaseStyle } from '../../shared/types/chase.types'
import type { InvestigationInput } from '../../shared/types/ipc'
import { saveInvestigation, useInvestigationStore } from '../investigations/investigation.store'
import { t } from '../../shared/i18n'
import { useLocale } from '../../shared/i18n/use-locale'
import { endChase, startChase } from './chase-control'
import ChaseMusic from './ChaseMusic'
import './chase.css'

/** The one who runs away is the prey: in a hunt, that is not the investigators. */
const HINTS = {
  flee: { farther: 'chase.fartherFlee', closer: 'chase.closerFlee', escaped: 'chase.escapedFlee', caught: 'chase.caughtFlee' },
  pursue: { farther: 'chase.fartherPursue', closer: 'chase.closerPursue', escaped: 'chase.escapedPursue', caught: 'chase.caughtPursue' }
} as const satisfies Record<ChaseRole, object>

/** From the farthest, at the top of the ladder, to the closest. */
const RUNGS = [...CHASE_DISTANCES].reverse()

/**
 * ChasePanel — Maestro de Perseguição. Every control has a fixed place: what
 * does not apply is off or unseen. Preparo also keeps the choices of the
 * investigation.
 */
export default function ChasePanel({ mode }: { mode: SessionMode }) {
  useLocale()
  const chase = useChaseStore()
  const { isActive, role, style, distance, round, dispatch } = chase
  const shortcuts = useShortcutsStore((s) => s.mode)
  const investigation = useInvestigationStore((s) => s.activeInvestigation)
  const [hasFailed, setHasFailed] = useState(false)
  const panel = useRef<HTMLElement>(null)
  const isPrep = mode === 'prep'
  const hints = HINTS[role]

  /** A button that goes away or turns off would take the focus with it: the current distance gets it. */
  const keepFocus = () => {
    if (!panel.current?.contains(document.activeElement)) return
    panel.current.querySelector<HTMLElement>(`[data-distance="${useChaseStore.getState().distance}"]`)?.focus()
  }

  const move = (delta: -1 | 1) => {
    dispatch({ type: 'distance_changed', delta })
    if (!canMove(useChaseStore.getState(), delta)) keepFocus()
  }

  /** The start and the ends. A double click must not reach what takes the place of the clicked button. */
  const leave = (event: MouseEvent, action: () => void) => {
    if (event.detail > 1) return
    action()
    keepFocus()
  }

  const save = async (data: Partial<InvestigationInput>) => {
    if (!investigation) return false
    setHasFailed(false)
    try {
      await saveInvestigation(investigation.id, data)
      return true
    } catch (cause) {
      console.error('[ChasePanel]', cause)
      setHasFailed(true)
      return false
    }
  }

  /** In Preparo it is also where the chases of this investigation happen from now on. */
  const chooseStyle = async (next: ChaseStyle) => {
    if (isPrep && !(await save({ chase_style: next }))) return
    dispatch({ type: 'style_set', style: next })
  }

  /** The title of a button says what it means, and its key. */
  const keyed = ({ keys }: SessionShortcut, hint: string) => {
    const key = keyLabel(keys[0], shortcuts)
    return { 'aria-keyshortcuts': key, title: key ? `${hint} (${key})` : hint }
  }
  const hintKey = ({ keys }: SessionShortcut) => {
    const key = keyLabel(keys[0], shortcuts)
    return key && <kbd aria-hidden="true">{key}</kbd>
  }

  return (
    <section ref={panel} className={`chase-panel is-${mode} ${isActive ? 'is-active' : ''}`} aria-label={t('chase.title')}>
      {isPrep && <h3 className="has-rule">{t('chase.title')}</h3>}
      <div className="chase-head">
        <div className="chase-roles segments" role="group" aria-label={t('chase.role')}>
          {CHASE_ROLES.map((option) => (
            <button key={option} type="button" aria-pressed={role === option} onClick={() => dispatch({ type: 'role_set', role: option })}>
              {t(`chase.role_${option}`)}
            </button>
          ))}
        </div>
        <button
          type="button"
          className="chase-round"
          aria-label={t('chase.roundLabel', { round })}
          title={t('chase.roundLabel', { round })}
          disabled={!isActive}
          onClick={() => dispatch({ type: 'round_advanced' })}
        >
          <span>{t('chase.round')}</span>
          <span className="numeric">{round}</span>
        </button>
      </div>
      <div className="chase-terrain">
        <select aria-label={t('chase.terrain')} data-hotkeys="" value={style} onChange={(e) => void chooseStyle(e.target.value as ChaseStyle)}>
          {CHASE_STYLES.map((option) => <option key={option} value={option}>{t(`chase.style_${option}`)}</option>)}
        </select>
        <button
          type="button"
          className="chase-cancel is-icon"
          aria-label={t('chase.cancel')}
          title={t('chase.cancel')}
          disabled={!isActive}
          onClick={(e) => leave(e, () => endChase('aborted'))}
        >
          <PiXBold aria-hidden="true" />
        </button>
      </div>
      <div className="chase-track">
        <div className="chase-ladder" role="group" aria-label={t('chase.distance')}>
          {RUNGS.map((value) => (
            <button
              key={value}
              type="button"
              className="chase-rung"
              data-distance={value}
              data-danger={dangerOf(value)}
              aria-pressed={distance === value}
              onClick={() => dispatch({ type: 'distance_changed', distance: value })}
            >
              <span className="chase-rung-number numeric">{value}</span>{' '}
              <span>{t(`chase.distance_${value}`)}</span>
            </button>
          ))}
        </div>
        <div className="chase-actions">
          <button type="button" className="chase-farther" disabled={!canMove(chase, 1)} {...keyed(SESSION_SHORTCUTS.chaseFarther, t(hints.farther))} onClick={() => move(1)}>
            <span className="chase-step"><PiArrowUpBold aria-hidden="true" /><span className="numeric">+1</span></span>{' '}
            <span>{t('chase.farther')}</span>
            {hintKey(SESSION_SHORTCUTS.chaseFarther)}
          </button>
          <button type="button" className="chase-closer" disabled={!canMove(chase, -1)} {...keyed(SESSION_SHORTCUTS.chaseCloser, t(hints.closer))} onClick={() => move(-1)}>
            <span className="chase-step"><PiArrowDownBold aria-hidden="true" /><span className="numeric">−1</span></span>{' '}
            <span>{t('chase.closer')}</span>
            {hintKey(SESSION_SHORTCUTS.chaseCloser)}
          </button>
          <button type="button" className="chase-failed" disabled={!isActive} {...keyed(SESSION_SHORTCUTS.chaseFailed, t('chase.failedHint'))} onClick={() => dispatch({ type: 'obstacle_failed' })}>
            <PiWarningFill aria-hidden="true" />
            <span>{t('chase.failed')}</span>
            {hintKey(SESSION_SHORTCUTS.chaseFailed)}
          </button>
          <button type="button" className="chase-cleared" disabled={!isActive} {...keyed(SESSION_SHORTCUTS.chaseCleared, t('chase.clearedHint'))} onClick={() => dispatch({ type: 'obstacle_cleared' })}>
            <PiCheckBold aria-hidden="true" />
            <span>{t('chase.cleared')}</span>
            {hintKey(SESSION_SHORTCUTS.chaseCleared)}
          </button>
        </div>
      </div>
      {/* The three share one place, so that no box changes */}
      <div className="chase-command">
        <button type="button" className="chase-start is-primary" {...keyed(SESSION_SHORTCUTS.chaseStart, t('chase.start'))} onClick={(e) => leave(e, () => startChase())}>
          <span>{t('chase.start')}</span>
          {hintKey(SESSION_SHORTCUTS.chaseStart)}
        </button>
        <button type="button" className="chase-escaped" title={t(hints.escaped)} onClick={(e) => leave(e, () => endChase('escaped'))}>
          {t('chase.escaped')}
        </button>
        <button type="button" className="chase-caught" title={t(hints.caught)} onClick={(e) => leave(e, () => endChase('caught'))}>
          {t('chase.caught')}
        </button>
      </div>
      {isPrep && (
        <>
          <label className="chase-check">
            <input type="checkbox" checked={chase.obstaclesMove} onChange={(e) => dispatch({ type: 'obstacles_move_set', obstaclesMove: e.target.checked })} />
            {t('chase.obstaclesMove')}
          </label>
          {investigation && <ChaseMusic investigation={investigation} onSave={(data) => void save(data)} />}
          {hasFailed && <p className="message is-error" role="alert">{t('chase.notSaved')}</p>}
        </>
      )}
    </section>
  )
}
