import { useState } from 'react'
import { useInvestigatorsStore } from '../../state/investigators.store'
import type { SessionInvestigator } from '../../state/investigators.store'
import { canLoseSanity, maxSanity } from '../../state/sanity-rules'
import { rollD10 } from '../../state/bout-table'
import { useSessionLog } from '../investigations/useSessionLog'
import type { GroupSanityMode, SanityEvent } from '../../shared/types/sanity.types'

/**
 * SanityPanel — Controle de Sanidade (Dentro da Investigação)
 *
 * The Keeper records losses, corrections and INT rolls here. The audio reacts
 * through useSanityReactor in the Session parent.
 */
export default function SanityPanel() {
  const investigators = useInvestigatorsStore((s) => s.investigators)
  const groupSanity = useInvestigatorsStore((s) => s.groupSanity)
  const groupThreshold = useInvestigatorsStore((s) => s.groupThreshold)
  const groupMode = useInvestigatorsStore((s) => s.groupMode)
  const setGroupMode = useInvestigatorsStore((s) => s.setGroupMode)
  const dispatchSanity = useInvestigatorsStore((s) => s.dispatchSanity)
  const { log } = useSessionLog()

  const changeSanity = (investigatorId: number, event: SanityEvent) => {
    const before = useInvestigatorsStore.getState()
    dispatchSanity(investigatorId, event)
    const after = useInvestigatorsStore.getState()
    if (after === before) return

    const newSanity = after.investigators.find((i) => i.id === investigatorId)?.sanity
    if (newSanity === before.investigators.find((i) => i.id === investigatorId)?.sanity) return
    log('sanity_change', { investigatorId, newSanity, groupSanity: after.groupSanity })
  }

  return (
    <div className="feature-sanity">
      <h3>Sanidade — Grupo: {groupSanity ?? '—'} [{groupThreshold}]</h3>
      <label>
        Valor do grupo{' '}
        <select value={groupMode} onChange={(e) => setGroupMode(e.target.value as GroupSanityMode)}>
          <option value="average">Média</option>
          <option value="worst">Pior</option>
        </select>
      </label>
      <button
        type="button"
        onClick={() => investigators.forEach(({ id }) => dispatchSanity(id, { type: 'day_ended' }))}
      >
        Encerrar o dia de jogo
      </button>
      {/* TODO: SanityBar component, InvestigatorSanityRow, MadnessTriggerButton */}
      {investigators.map((investigator) => (
        <SanityRow
          key={investigator.id}
          investigator={investigator}
          onEvent={(event) => changeSanity(investigator.id, event)}
        />
      ))}
    </div>
  )
}

interface SanityRowProps {
  investigator: SessionInvestigator
  onEvent: (event: SanityEvent) => void
}

function SanityRow({ investigator, onEvent }: SanityRowProps) {
  const [points, setPoints] = useState('')
  const { mind, character_name: name, status } = investigator
  const { phase } = mind
  const isDead = status === 'dead'
  const isEmpty = points.trim() === ''

  const send = (event: SanityEvent) => {
    onEvent(event)
    setPoints('')
  }

  return (
    <div className="sanity-row">
      <span>{name}</span>
      <span>{mind.sanity}/{maxSanity(mind.mythos)}</span>
      <input
        type="number"
        aria-label={`Pontos de Sanidade de ${name}`}
        min={0}
        step={1}
        value={points}
        disabled={isDead}
        onChange={(e) => setPoints(e.target.value)}
      />
      <button
        type="button"
        disabled={isDead || isEmpty || !canLoseSanity(mind)}
        onClick={() => send({ type: 'sanity_lost', amount: Number(points) })}
      >
        Perder
      </button>
      <button
        type="button"
        disabled={isDead || isEmpty}
        onClick={() => send({ type: 'sanity_gained', amount: Number(points) })}
      >
        Recuperar
      </button>
      <button
        type="button"
        disabled={isDead || isEmpty}
        onClick={() => send({ type: 'sanity_corrected', sanity: Number(points) })}
      >
        Corrigir valor
      </button>
      {!isDead && phase.name === 'int_check' && (
        <>
          <button type="button" onClick={() => onEvent({ type: 'int_check_passed', hours: rollD10() })}>
            INT: passou
          </button>
          <button type="button" onClick={() => onEvent({ type: 'int_check_failed' })}>
            INT: falhou
          </button>
        </>
      )}
      {!isDead && phase.name === 'latent' && phase.insanity.type === 'temporary' && (
        <button type="button" onClick={() => onEvent({ type: 'temporary_insanity_ended' })}>
          Encerrar insanidade temporária ({phase.insanity.hours} h)
        </button>
      )}
      {!isDead && phase.name === 'latent' && phase.insanity.type === 'indefinite' && (
        <button type="button" onClick={() => onEvent({ type: 'indefinite_insanity_cured' })}>
          Curar insanidade indefinida
        </button>
      )}
    </div>
  )
}
