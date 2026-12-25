import { useRef, useState } from 'react'
import type { MouseEvent } from 'react'
import { useInvestigatorsStore } from '../../state/investigators.store'
import { boutFromRoll, rollD10 } from '../../state/bout-table'
import { boutLabel, boutShortLabel, describeBout } from '../../shared/game-labels'
import { BOUT_KINDS } from '../../shared/types/sanity.types'
import type { BoutKind, SanityEvent } from '../../shared/types/sanity.types'
import type { Investigator } from '../../shared/types/investigation.types'
import type { SessionMode } from '../../state/audio.store'
import Modal from '../../shared/ui/modal/modal'
import { t } from '../../shared/i18n'
import { useLocale } from '../../shared/i18n/use-locale'
import './madness.css'

type BoutControlsProps = {
  investigator: Investigator
  /** Cures are decided between sessions, not in the middle of a scene. */
  mode: SessionMode
}

/**
 * BoutControls — what the Keeper can decide about one mind right now: the INT
 * roll, the bout of madness (rolled on 1D10 or chosen) and its end. The box
 * stays when there is nothing to decide, to keep its place and the focus.
 */
export default function BoutControls({ investigator, mode }: BoutControlsProps) {
  useLocale()
  const dispatch = useInvestigatorsStore((s) => s.dispatchSanity)
  const [chosen, setChosen] = useState<BoutKind | ''>('')
  const [isCuring, setIsCuring] = useState(false)
  const box = useRef<HTMLDivElement>(null)
  const { id, character_name: name, status, mind } = investigator
  const { phase } = mind
  if (status === 'dead') return null

  const decide = (event: SanityEvent) => {
    dispatch(id, event)
    setChosen('')
    // The button that decided is about to go away, and would take the focus with it
    box.current?.focus()
  }
  /** One button takes the place of the other: a double click would undo what its first click did. */
  const decideOnClick = (e: MouseEvent, event: SanityEvent) => {
    if (e.detail <= 1) decide(event)
  }
  const isTemporary = phase.name === 'latent' && phase.insanity.type === 'temporary'

  return (
    <div ref={box} className="bout-controls" role="group" aria-label={t('sanity.boutGroup', { name })} tabIndex={-1}>
      {phase.name === 'int_check' && (
        <>
          <button type="button" className="is-urgent" onClick={(e) => decideOnClick(e, { type: 'int_check_passed', hours: rollD10() })}>
            {t('sanity.intPassed')}
          </button>
          <button type="button" className="is-urgent" onClick={(e) => decideOnClick(e, { type: 'int_check_failed' })}>{t('sanity.intFailed')}</button>
        </>
      )}
      {phase.name === 'bout' && (
        <button
          type="button"
          className="bout-end"
          title={mode === 'live' ? t('sanity.endBoutNamed', { bout: describeBout(phase.bout) }) : undefined}
          onClick={(e) => decideOnClick(e, { type: 'bout_ended' })}
        >
          {mode === 'live' ? <EndBoutText text={t('sanity.endBoutNamed', { bout: describeBout(phase.bout) })} /> : t('sanity.endBout')}
        </button>
      )}
      {(phase.name === 'bout_due' || phase.name === 'latent') && (
        <>
          <select
            aria-label={t('sanity.boutFor', { name })}
            data-hotkeys={mode === 'live' ? '' : undefined}
            value={chosen}
            onChange={(e) => setChosen(e.target.value as BoutKind | '')}
          >
            <option value="">{t('sanity.rollIt')}</option>
            {BOUT_KINDS.map((kind, i) => (
              <option key={kind} value={kind}>{i + 1}. {mode === 'live' ? boutShortLabel(kind) : boutLabel(kind)}</option>
            ))}
          </select>
          <button
            type="button"
            className={phase.name === 'bout_due' ? 'is-urgent' : ''}
            onClick={(e) => decideOnClick(e, { type: 'bout_started', kind: chosen || boutFromRoll(rollD10()), rounds: rollD10() })}
          >
            {t('sanity.startBout')}
          </button>
        </>
      )}
      {mode === 'prep' && phase.name === 'latent' && (
        <button type="button" onClick={() => setIsCuring(true)}>{t(isTemporary ? 'sanity.hoursPassed' : 'sanity.cure')}</button>
      )}
      {isCuring && (
        <Modal title={t(isTemporary ? 'sanity.hoursPassedTitle' : 'sanity.cureTitle', { name })} onClose={() => setIsCuring(false)}>
          <p>
            {isTemporary ? t('sanity.temporaryEnds') : t('sanity.indefiniteEnds', { sanity: mind.sanity })}
          </p>
          <p>{t('sanity.noUndo')}</p>
          <div className="actions">
            <button type="button" data-ui-sound="small" onClick={() => setIsCuring(false)}>{t('common.cancel')}</button>
            <button
              type="button"
              data-ui-sound="small"
              className="is-primary"
              onClick={() => {
                setIsCuring(false)
                decide({ type: isTemporary ? 'temporary_insanity_ended' : 'indefinite_insanity_cured' })
                // The dialog gives the focus back to a button that is gone
                setTimeout(() => box.current?.focus())
              }}
            >
              {t(isTemporary ? 'sanity.endInsanity' : 'sanity.cure')}
            </button>
          </div>
        </Modal>
      )}
    </div>
  )
}

/** "Encerrar o surto: <bout>" in two parts, for where each one needs a line of its own. */
function EndBoutText({ text }: { text: string }) {
  const at = text.indexOf(':') + 1
  return (
    <>
      <span>{text.slice(0, at)}</span>
      <span>{text.slice(at)}</span>
    </>
  )
}
