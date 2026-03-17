import { useState } from 'react'
import { useInvestigatorsStore } from '../../state/investigators.store'
import { canLoseSanity } from '../../state/sanity-rules'
import { describePhase } from '../../shared/game-labels'
import type { Investigator } from '../../shared/types/investigation.types'
import BoutControls from '../madness'
import './sanity.css'

const QUICK_LOSSES = [1, 2, 3, 4, 5, 6, 8, 10]

/**
 * SanityRail — Controle de Sanidade no modo Ao Vivo. Everyone is in sight; the
 * chosen investigator takes the loss.
 */
export default function SanityRail() {
  const investigators = useInvestigatorsStore((s) => s.investigators)
  const [chosenId, setChosenId] = useState<number | null>(null)
  const playing = investigators.filter(({ status, mind }) => status !== 'dead' && mind.phase.name !== 'permanent')
  const chosen = playing.find(({ id }) => id === chosenId) ?? playing[0]
  const worst = Math.min(...playing.map(({ sanity }) => sanity))

  if (investigators.length === 0) {
    return (
      <section className="sanity-rail" aria-label="Sanidade">
        <p className="session-hint">Nenhum investigador. Cadastre o grupo no Preparo.</p>
      </section>
    )
  }

  return (
    <section className="sanity-rail" aria-label="Sanidade">
      <ul className="sanity-list">
        {investigators.map((investigator) => {
          const { id, character_name: name, sanity, status, mind } = investigator
          const isOut = !playing.includes(investigator)
          const isWorst = playing.length > 1 && !isOut && sanity === worst
          return (
            <li key={id} className={`sanity-entry ${isOut ? 'is-out' : ''}`}>
              <button
                type="button"
                className="sanity-pick"
                aria-pressed={id === chosen?.id}
                disabled={isOut}
                onClick={() => setChosenId(id)}
              >
                <span className="sanity-who">
                  <span className="sanity-name">{name}</span>
                  <span className="sanity-phase">{status === 'dead' ? 'Morto' : describePhase(mind.phase)}</span>
                </span>
                <span className="sanity-value">
                  {sanity}
                  {isWorst && <span className="sanity-worst">pior</span>}
                </span>
              </button>
              <BoutControls investigator={investigator} />
            </li>
          )
        })}
      </ul>
      {chosen && <LossPad key={chosen.id} investigator={chosen} />}
    </section>
  )
}

function LossPad({ investigator }: { investigator: Investigator }) {
  const dispatch = useInvestigatorsStore((s) => s.dispatchSanity)
  const [text, setText] = useState('')
  const { id, character_name: name, mind } = investigator
  const canLose = canLoseSanity(mind)
  const points = /^\d{1,2}$/.test(text) ? Number(text) : 0

  const lose = (amount: number) => {
    dispatch(id, { type: 'sanity_lost', amount })
    setText('')
  }

  return (
    <div className="loss-pad" role="group" aria-label={`Perda de Sanidade de ${name}`}>
      <p className="loss-title">
        {canLose ? <>{name} perde</> : <>{name} não perde Sanidade durante o surto</>}
      </p>
      <div className="loss-grid">
        {QUICK_LOSSES.map((amount) => (
          <button
            key={amount}
            type="button"
            disabled={!canLose}
            aria-label={`Perder ${amount}`}
            onClick={() => lose(amount)}
          >
            {amount}
          </button>
        ))}
      </div>
      <div className="loss-other">
        <input
          type="text"
          inputMode="numeric"
          maxLength={2}
          placeholder="Outro"
          aria-label={`Outro valor para ${name}`}
          value={text}
          onChange={(e) => setText(e.target.value.trim())}
        />
        <button type="button" disabled={!canLose || points === 0} onClick={() => lose(points)}>Perder</button>
        <button
          type="button"
          disabled={points === 0}
          onClick={() => {
            dispatch(id, { type: 'sanity_gained', amount: points })
            setText('')
          }}
        >
          Ganhar
        </button>
      </div>
    </div>
  )
}
