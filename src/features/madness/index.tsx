import { useInvestigatorsStore } from '../../state/investigators.store'
import { boutFromRoll, rollD10 } from '../../state/bout-table'
import { BOUT_LABELS } from '../../shared/game-labels'
import { BOUT_KINDS } from '../../shared/types/sanity.types'
import type { BoutKind } from '../../shared/types/sanity.types'
import type { Investigator } from '../../shared/types/investigation.types'
import './madness.css'

type BoutControlsProps = {
  investigator: Investigator
  /** Cures are decided between sessions, not in the middle of a scene. */
  canCure?: boolean
}

/**
 * BoutControls — what the Keeper can decide about one mind right now: the INT
 * roll, the bout of madness (rolled on 1D10 or chosen) and its end.
 */
export default function BoutControls({ investigator, canCure = false }: BoutControlsProps) {
  const dispatch = useInvestigatorsStore((s) => s.dispatchSanity)
  const { id, character_name: name, status, mind } = investigator
  const { phase } = mind
  if (status === 'dead') return null

  const startBout = (kind: BoutKind) => dispatch(id, { type: 'bout_started', kind, rounds: rollD10() })

  if (phase.name === 'int_check') {
    return (
      <div className="bout-controls" role="group" aria-label={`Teste de INT de ${name}`}>
        <button type="button" className="is-urgent" onClick={() => dispatch(id, { type: 'int_check_passed', hours: rollD10() })}>
          INT passou
        </button>
        <button type="button" onClick={() => dispatch(id, { type: 'int_check_failed' })}>INT falhou</button>
      </div>
    )
  }

  if (phase.name === 'bout') {
    return (
      <div className="bout-controls">
        <button type="button" onClick={() => dispatch(id, { type: 'bout_ended' })}>Encerrar o surto</button>
      </div>
    )
  }

  if (phase.name !== 'bout_due' && phase.name !== 'latent') return null

  return (
    <div className="bout-controls" role="group" aria-label={`Surto de ${name}`}>
      <button
        type="button"
        className={phase.name === 'bout_due' ? 'is-urgent' : ''}
        onClick={() => startBout(boutFromRoll(rollD10()))}
      >
        Sortear surto
      </button>
      <select
        aria-label={`Escolher o surto de ${name}`}
        value=""
        onChange={(e) => startBout(e.target.value as BoutKind)}
      >
        <option value="" disabled>Escolher…</option>
        {BOUT_KINDS.map((kind, i) => (
          <option key={kind} value={kind}>{i + 1}. {BOUT_LABELS[kind]}</option>
        ))}
      </select>
      {canCure && phase.insanity.type === 'temporary' && (
        <button type="button" onClick={() => dispatch(id, { type: 'temporary_insanity_ended' })}>As horas passaram</button>
      )}
      {canCure && phase.insanity.type === 'indefinite' && (
        <button type="button" onClick={() => dispatch(id, { type: 'indefinite_insanity_cured' })}>Curar</button>
      )}
    </div>
  )
}
