import { useState } from 'react'
import { useInvestigatorsStore } from '../../state/investigators.store'
import { canLoseSanity, maxSanity } from '../../state/sanity-rules'
import { describePhase } from '../../shared/game-labels'
import type { Investigator } from '../../shared/types/investigation.types'
import type { InvestigatorData } from '../../shared/types/ipc'
import type { GroupSanityMode } from '../../shared/types/sanity.types'
import BoutControls from '../madness'
import DeleteInvestigatorModal from './DeleteInvestigatorModal'
import InvestigatorFormModal from './InvestigatorFormModal'
import './investigators.css'

type OpenModal = { kind: 'create' } | { kind: 'edit' | 'delete'; investigator: Investigator }

/** InvestigatorsPanel — as fichas do grupo, no modo Preparo. */
export default function InvestigatorsPanel({ investigationId }: { investigationId: number }) {
  const { investigators, groupMode, setGroupMode, addInvestigator, removeInvestigator, editInvestigator, dispatchSanity } =
    useInvestigatorsStore()
  const [modal, setModal] = useState<OpenModal | null>(null)
  const close = () => setModal(null)

  const create = async (data: InvestigatorData) =>
    addInvestigator(await window.api.createInvestigator({ investigation_id: investigationId, ...data }))

  const remove = async (id: number) => {
    await window.api.deleteInvestigator(id)
    removeInvestigator(id)
  }

  return (
    <div className="investigators">
      <div className="investigators-bar">
        <button type="button" className="is-primary" onClick={() => setModal({ kind: 'create' })}>+ Novo investigador</button>
        {investigators.length > 0 && (
          <>
            <label>
              O som segue{' '}
              <select value={groupMode} onChange={(e) => setGroupMode(e.target.value as GroupSanityMode)}>
                <option value="average">a média do grupo</option>
                <option value="worst">quem está pior</option>
              </select>
            </label>
            <button
              type="button"
              onClick={() => investigators.forEach(({ id }) => dispatchSanity(id, { type: 'day_ended' }))}
            >
              Encerrar o dia de jogo
            </button>
          </>
        )}
      </div>

      {investigators.length === 0 ? (
        <p className="session-hint">
          Cadastre o grupo para a trilha acompanhar a Sanidade. Cada mudança é salva na hora.
        </p>
      ) : (
        <ul className="sheets">
          {investigators.map((investigator) => (
            <InvestigatorSheet
              key={investigator.id}
              investigator={investigator}
              onEdit={() => setModal({ kind: 'edit', investigator })}
              onDelete={() => setModal({ kind: 'delete', investigator })}
            />
          ))}
        </ul>
      )}

      {modal?.kind === 'create' && <InvestigatorFormModal onCreate={create} onClose={close} />}
      {modal?.kind === 'edit' && (
        <InvestigatorFormModal
          investigator={modal.investigator}
          onEdit={({ events, ...details }) => {
            const { id } = modal.investigator
            // The dead do not take events, so death goes on last and comes off first
            editInvestigator(id, { ...details, isDead: false })
            events.forEach((event) => dispatchSanity(id, event))
            if (details.isDead) editInvestigator(id, details)
          }}
          onClose={close}
        />
      )}
      {modal?.kind === 'delete' && (
        <DeleteInvestigatorModal
          investigator={modal.investigator}
          onConfirm={() => remove(modal.investigator.id)}
          onClose={close}
        />
      )}
    </div>
  )
}

type InvestigatorSheetProps = {
  investigator: Investigator
  onEdit: () => void
  onDelete: () => void
}

function InvestigatorSheet({ investigator, onEdit, onDelete }: InvestigatorSheetProps) {
  const dispatch = useInvestigatorsStore((s) => s.dispatchSanity)
  const { id, character_name: name, player_name: player, sanity, status, mind } = investigator
  const isDead = status === 'dead'
  const max = maxSanity(mind.mythos)

  return (
    <li className={`sheet ${isDead ? 'is-dead' : ''}`}>
      <div className="sheet-heading">
        <div>
          <h3>{name}</h3>
          <p className="sheet-player">Jogador: {player}</p>
        </div>
        <p className="sheet-sanity">
          <span className="sheet-points">{sanity}</span> de {max}
        </p>
      </div>
      <meter min={0} max={99} value={sanity} aria-label={`Sanidade de ${name}`} />
      <p className="sheet-phase">{isDead ? 'Morto' : describePhase(mind.phase)}</p>
      <p className="sheet-details">
        Mythos {mind.mythos}. Começou o dia com {mind.dayStart} e perdeu {mind.dayLoss}.
      </p>
      <div className="sheet-buttons">
        <button type="button" aria-label={`${name} perde 1`} disabled={isDead || !canLoseSanity(mind)} onClick={() => dispatch(id, { type: 'sanity_lost', amount: 1 })}>−1</button>
        <button type="button" aria-label={`${name} perde 5`} disabled={isDead || !canLoseSanity(mind)} onClick={() => dispatch(id, { type: 'sanity_lost', amount: 5 })}>−5</button>
        <button type="button" aria-label={`${name} ganha 1`} disabled={isDead || sanity === 0 || sanity >= max} onClick={() => dispatch(id, { type: 'sanity_gained', amount: 1 })}>+1</button>
        <button type="button" aria-label={`Editar ${name}`} onClick={onEdit}>Editar</button>
        <button type="button" className="is-quiet-danger" aria-label={`Excluir ${name}`} onClick={onDelete}>Excluir</button>
      </div>
      <BoutControls investigator={investigator} canCure />
    </li>
  )
}
