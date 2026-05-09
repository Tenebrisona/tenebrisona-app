import { useRef, useState } from 'react'
import type { MouseEvent } from 'react'
import { useInvestigatorsStore } from '../../state/investigators.store'
import { boutFromRoll, rollD10 } from '../../state/bout-table'
import { BOUT_LABELS, describeBout } from '../../shared/game-labels'
import { BOUT_KINDS } from '../../shared/types/sanity.types'
import type { BoutKind, SanityEvent } from '../../shared/types/sanity.types'
import type { Investigator } from '../../shared/types/investigation.types'
import type { SessionMode } from '../../state/audio.store'
import Modal from '../../shared/ui/modal/modal'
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
    <div ref={box} className="bout-controls" role="group" aria-label={`Surto de ${name}`} tabIndex={-1}>
      {phase.name === 'int_check' && (
        <>
          <button type="button" className="is-urgent" onClick={(e) => decideOnClick(e, { type: 'int_check_passed', hours: rollD10() })}>
            INT passou
          </button>
          <button type="button" className="is-urgent" onClick={(e) => decideOnClick(e, { type: 'int_check_failed' })}>INT falhou</button>
        </>
      )}
      {phase.name === 'bout' && (
        <button type="button" className="bout-end" onClick={(e) => decideOnClick(e, { type: 'bout_ended' })}>
          Encerrar o surto{mode === 'live' && `: ${describeBout(phase.bout)}`}
        </button>
      )}
      {(phase.name === 'bout_due' || phase.name === 'latent') && (
        <>
          <select
            aria-label={`Surto para ${name}`}
            data-hotkeys={mode === 'live' ? '' : undefined}
            value={chosen}
            onChange={(e) => setChosen(e.target.value as BoutKind | '')}
          >
            <option value="">Sortear</option>
            {BOUT_KINDS.map((kind, i) => (
              <option key={kind} value={kind}>{i + 1}. {BOUT_LABELS[kind]}</option>
            ))}
          </select>
          <button
            type="button"
            className={phase.name === 'bout_due' ? 'is-urgent' : ''}
            onClick={(e) => decideOnClick(e, { type: 'bout_started', kind: chosen || boutFromRoll(rollD10()), rounds: rollD10() })}
          >
            Iniciar surto
          </button>
        </>
      )}
      {mode === 'prep' && phase.name === 'latent' && (
        <button type="button" onClick={() => setIsCuring(true)}>{isTemporary ? 'As horas passaram' : 'Curar'}</button>
      )}
      {isCuring && (
        <Modal title={isTemporary ? `As horas passaram para ${name}?` : `Curar ${name}?`} onClose={() => setIsCuring(false)}>
          <p>
            {isTemporary
              ? 'A insanidade temporária termina, e uma nova perda pequena não causa mais surto. A Sanidade não muda.'
              : `A insanidade indefinida termina, e a conta do dia recomeça em ${mind.sanity}. A cicatriz sonora some se ninguém mais no grupo tiver uma. A Sanidade não muda.`}
          </p>
          <p>Não dá para desfazer.</p>
          <div className="actions">
            <button type="button" onClick={() => setIsCuring(false)}>Cancelar</button>
            <button
              type="button"
              className="is-primary"
              onClick={() => {
                setIsCuring(false)
                decide({ type: isTemporary ? 'temporary_insanity_ended' : 'indefinite_insanity_cured' })
                // The dialog gives the focus back to a button that is gone
                setTimeout(() => box.current?.focus())
              }}
            >
              {isTemporary ? 'Encerrar a insanidade' : 'Curar'}
            </button>
          </div>
        </Modal>
      )}
    </div>
  )
}
