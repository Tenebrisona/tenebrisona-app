import { useRef, useState } from 'react'
import type { FormEvent } from 'react'
import { PiSkullFill, PiTrendDownBold, PiWarningFill } from 'react-icons/pi'
import { useInvestigatorsStore } from '../../state/investigators.store'
import { isInPlay, worstOff } from '../../state/group-sanity'
import { canLoseSanity, needsDecision } from '../../state/sanity-rules'
import { describePhase, describePhaseBriefly } from '../../shared/game-labels'
import type { Investigator } from '../../shared/types/investigation.types'
import BoutControls from '../madness'
import './sanity.css'

const QUICK_LOSSES = [1, 2, 3, 4, 5, 6, 8, 10]

/**
 * SanityRail — Controle de Sanidade no modo Ao Vivo. Everyone is in sight; the
 * chosen investigator takes the loss, and what a bout asks for has its own place
 * below, so that nothing in the list ever moves.
 */
export default function SanityRail() {
  const investigators = useInvestigatorsStore((s) => s.investigators)
  const [chosenId, setChosenId] = useState<number | null>(null)
  const playing = investigators.filter(isInPlay)
  // Whoever is chosen stays, even out of play: the next click must not take Sanity from somebody else
  const chosen = investigators.find(({ id }) => id === chosenId) ?? playing[0]
  const worst = worstOff(investigators)

  if (investigators.length === 0) {
    return (
      <section className="sanity-rail" aria-label="Sanidade">
        <p className="hint">Nenhum investigador. Cadastre o grupo no Preparo.</p>
      </section>
    )
  }

  return (
    <section className="sanity-rail" aria-label="Sanidade">
      <ul className="sanity-list">
        {investigators.map((investigator) => {
          const { id, character_name: name, sanity, status, mind } = investigator
          const isDead = status === 'dead'
          const isWorst = worst.includes(id)
          const isUrgent = !isDead && needsDecision(mind)
          const phase = isDead ? 'Morto' : describePhase(mind.phase)
          return (
            <li key={id}>
              <button
                type="button"
                className={`sanity-pick ${isWorst ? 'is-worst' : ''} ${isUrgent ? 'is-urgent' : ''}`}
                title={`${name}: ${phase}`}
                aria-label={`${name}, Sanidade ${sanity}${isWorst ? ', pior do grupo' : ''}. ${phase}`}
                aria-pressed={id === chosen?.id}
                disabled={!playing.includes(investigator)}
                onClick={() => setChosenId(id)}
              >
                <span className="sanity-name">{name}</span>
                <span className="sanity-value numeric">{sanity}</span>
                {isWorst && <span className="sanity-worst"><PiTrendDownBold aria-hidden="true" />pior</span>}
                <span className="sanity-phase">
                  {isUrgent && <PiWarningFill aria-hidden="true" />}
                  {isDead && <PiSkullFill aria-hidden="true" />}
                  {isDead ? 'Morto' : describePhaseBriefly(mind.phase)}
                </span>
              </button>
            </li>
          )
        })}
      </ul>
      {chosen && <LossPad key={chosen.id} investigator={chosen} onChange={() => setChosenId(chosen.id)} />}
    </section>
  )
}

function LossPad({ investigator, onChange }: { investigator: Investigator; onChange: () => void }) {
  const dispatch = useInvestigatorsStore((s) => s.dispatchSanity)
  const [text, setText] = useState('')
  const pad = useRef<HTMLDivElement>(null)
  const { id, character_name: name, mind } = investigator
  const isPlaying = isInPlay(investigator)
  const canLose = isPlaying && canLoseSanity(mind)
  const points = /^\d{1,2}$/.test(text) ? Number(text) : 0

  const change = (type: 'sanity_lost' | 'sanity_gained', amount: number) => {
    onChange()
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
    <div ref={pad} className="loss-pad" role="group" aria-label={`Perda de Sanidade de ${name}`} tabIndex={-1}>
      <p className="loss-title" title={name}>
        {canLose && <><strong>{name}</strong> perde</>}
        {!canLose && isPlaying && 'Não perde Sanidade agora'}
        {!isPlaying && <>Fora de jogo: <strong>{name}</strong></>}
      </p>
      <div className="loss-grid">
        {QUICK_LOSSES.map((amount) => (
          <button
            key={amount}
            type="button"
            className="numeric"
            disabled={!canLose}
            aria-label={`Perder ${amount}`}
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
          placeholder="Outro"
          aria-label={`Outro valor para ${name}`}
          data-hotkeys=""
          value={text}
          onChange={(e) => setText(e.target.value.trim())}
        />
        <button type="submit" disabled={!canLose || points === 0}>Perder</button>
        <button type="button" disabled={!isPlaying || points === 0} onClick={() => change('sanity_gained', points)}>Ganhar</button>
      </form>
      <BoutControls investigator={investigator} mode="live" />
    </div>
  )
}
