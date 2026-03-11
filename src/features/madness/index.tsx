import { useInvestigatorsStore } from '../../state/investigators.store'
import { boutFromRoll, rollD10 } from '../../state/bout-table'
import { useSessionLog } from '../investigations/useSessionLog'
import { BOUT_KINDS } from '../../shared/types/sanity.types'
import type { BoutKind } from '../../shared/types/sanity.types'

const BOUT_LABELS: Record<BoutKind, string> = {
  amnesia: 'Amnésia',
  psychosomatic_disability: 'Deficiência psicossomática',
  violence: 'Violência',
  paranoia: 'Paranoia',
  significant_person: 'Pessoa significativa',
  faint: 'Desmaio',
  flee: 'Fuga em pânico',
  hysteria: 'Histeria',
  phobia: 'Fobia',
  mania: 'Mania'
}

/**
 * MadnessPanel — Gatilhos de "Surtos de Loucura" (Dentro do Controle de Sanidade)
 *
 * Starts and ends the bout of madness of each investigator who can have one,
 * rolled on the 1D10 table or chosen by the Keeper.
 */
export default function MadnessPanel() {
  const investigators = useInvestigatorsStore((s) => s.investigators)
  const dispatchSanity = useInvestigatorsStore((s) => s.dispatchSanity)
  const { log } = useSessionLog()

  const startBout = (investigatorId: number, kind: BoutKind, mode: 'auto' | 'manual') => {
    const before = useInvestigatorsStore.getState()
    const rounds = rollD10()
    dispatchSanity(investigatorId, { type: 'bout_started', kind, rounds })
    if (useInvestigatorsStore.getState() === before) return

    log('madness_triggered', { investigatorId, type: kind, rounds, mode })
    // TODO: fire corresponding audio macro via AudioEngine
  }

  return (
    <div className="feature-madness">
      <h3>Surtos de Loucura</h3>
      {investigators
        .filter((investigator) => investigator.status !== 'dead')
        .map(({ id, character_name: name, mind: { phase } }) => {
          if (phase.name === 'bout') {
            return (
              <div key={id} className="active-madness">
                {name}: <strong>{BOUT_LABELS[phase.bout.kind]}</strong> (rodadas: {phase.bout.rounds})
                <button type="button" onClick={() => dispatchSanity(id, { type: 'bout_ended' })}>
                  Encerrar
                </button>
              </div>
            )
          }
          if (phase.name !== 'bout_due' && phase.name !== 'latent') return null

          return (
            <div key={id} role="group" aria-label={name}>
              <strong>{name}</strong>
              <button type="button" className="auto-surto-btn" onClick={() => startBout(id, boutFromRoll(rollD10()), 'auto')}>
                Acesso de Loucura (1d10)
              </button>
              <div className="madness-grid">
                {BOUT_KINDS.map((kind) => (
                  <button key={kind} type="button" className="madness-btn" onClick={() => startBout(id, kind, 'manual')}>
                    {BOUT_LABELS[kind]}
                  </button>
                ))}
              </div>
            </div>
          )
        })}
      {/* TODO: Indefinite Madness / Sonic Scar panel, Focused Hallucination (headphones mode) */}
    </div>
  )
}
