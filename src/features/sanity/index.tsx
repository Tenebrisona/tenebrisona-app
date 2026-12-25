import { useRef, useState } from 'react'
import type { FormEvent } from 'react'
import { PiSkullFill, PiTrendDownBold, PiWarningFill } from 'react-icons/pi'
import { chosenInvestigator, useInvestigatorsStore } from '../../state/investigators.store'
import { isInPlay, worstOff } from '../../state/group-sanity'
import { canLoseSanity, needsDecision } from '../../state/sanity-rules'
import { describePhase, describePhaseBriefly } from '../../shared/game-labels'
import type { Investigator } from '../../shared/types/investigation.types'
import BoutControls from '../madness'
import LiveWhisper from '../whispers/LiveWhisper'
import UndoLoss from './UndoLoss'
import { t } from '../../shared/i18n'
import { useLocale } from '../../shared/i18n/use-locale'
import './sanity.css'

const QUICK_LOSSES = [1, 2, 3, 4, 5, 6, 8, 10]

/**
 * SanityRail — Controle de Sanidade no modo Ao Vivo. Everyone is in sight; the
 * chosen investigator takes the loss, and what a bout asks for has its own place
 * below, so that nothing in the list ever moves.
 */
export default function SanityRail() {
  useLocale()
  const investigators = useInvestigatorsStore((s) => s.investigators)
  const chosen = useInvestigatorsStore(chosenInvestigator)
  const choose = useInvestigatorsStore((s) => s.chooseInvestigator)
  const worst = worstOff(investigators)

  if (investigators.length === 0) {
    return (
      <section className="sanity-rail" aria-label={t('sanity.rail')}>
        <p className="hint">{t('sanity.noInvestigator')}</p>
      </section>
    )
  }

  return (
    <section className="sanity-rail" aria-label={t('sanity.rail')}>
      <ul className="sanity-list">
        {investigators.map((investigator) => {
          const { id, character_name: name, sanity, status, mind } = investigator
          const isDead = status === 'dead'
          const isWorst = worst.includes(id)
          const isUrgent = !isDead && needsDecision(mind)
          const phase = isDead ? t('game.dead') : describePhase(mind.phase)
          return (
            <li key={id}>
              <button
                type="button"
                className={`sanity-pick ${isWorst ? 'is-worst' : ''} ${isUrgent ? 'is-urgent' : ''}`}
                title={`${name}: ${phase}`}
                aria-label={t(isWorst ? 'sanity.pickWorst' : 'sanity.pick', { name, sanity, phase })}
                aria-pressed={id === chosen?.id}
                disabled={!isInPlay(investigator)}
                onClick={() => choose(id)}
              >
                <span className="sanity-name">{name}</span>
                <span className="sanity-value numeric">{sanity}</span>
                {isWorst && <span className="sanity-worst"><PiTrendDownBold aria-hidden="true" />{t('sanity.worst')}</span>}
                <span className="sanity-phase">
                  {isUrgent && <PiWarningFill aria-hidden="true" />}
                  {isDead && <PiSkullFill aria-hidden="true" />}
                  {isDead ? t('game.dead') : describePhaseBriefly(mind.phase)}
                </span>
              </button>
            </li>
          )
        })}
      </ul>
      {chosen && <LossPad key={chosen.id} investigator={chosen} />}
    </section>
  )
}

function LossPad({ investigator }: { investigator: Investigator }) {
  useLocale()
  const dispatch = useInvestigatorsStore((s) => s.dispatchSanity)
  const choose = useInvestigatorsStore((s) => s.chooseInvestigator)
  const [text, setText] = useState('')
  const pad = useRef<HTMLDivElement>(null)
  const { id, character_name: name, mind } = investigator
  const isPlaying = isInPlay(investigator)
  const canLose = isPlaying && canLoseSanity(mind)
  const points = /^\d{1,2}$/.test(text) ? Number(text) : 0

  const change = (type: 'sanity_lost' | 'sanity_gained', amount: number) => {
    choose(id)
    dispatch(id, { type, amount })
    setText('')
    // The button may be off now, and would take the focus with it. Whoever is typing stays in the field
    if (document.activeElement instanceof HTMLButtonElement) pad.current?.focus()
  }

  const submit = (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault()
    if (canLose && points > 0) change('sanity_lost', points)
  }

  return (
    <div ref={pad} className="loss-pad" role="group" aria-label={t('sanity.lossPad', { name })} tabIndex={-1}>
      <p className="loss-title" title={name}>
        {canLose && <><strong>{name}</strong> {t('sanity.loses')}</>}
        {!canLose && isPlaying && t('sanity.cannotLose')}
        {!isPlaying && <>{t('sanity.outOfPlay')} <strong>{name}</strong></>}
      </p>
      <div className="loss-grid">
        {QUICK_LOSSES.map((amount) => (
          <button
            key={amount}
            type="button"
            className="numeric"
            disabled={!canLose}
            aria-label={t('sanity.loseAmount', { amount })}
            onClick={() => change('sanity_lost', amount)}
          >
            {amount}
          </button>
        ))}
      </div>
      <form className="loss-other" onSubmit={submit}>
        <input
          type="text"
          inputMode="numeric"
          maxLength={2}
          placeholder={t('sanity.other')}
          aria-label={t('sanity.otherFor', { name })}
          data-hotkeys=""
          value={text}
          onChange={(e) => setText(e.target.value.trim())}
        />
        <button type="submit" disabled={!canLose || points === 0}>{t('sanity.lose')}</button>
        <button type="button" disabled={!isPlaying || points === 0} onClick={() => change('sanity_gained', points)}>{t('sanity.gain')}</button>
        <UndoLoss mode="live" />
      </form>
      <div className="loss-mind">
        <BoutControls investigator={investigator} mode="live" />
        <LiveWhisper investigator={investigator} />
      </div>
    </div>
  )
}
