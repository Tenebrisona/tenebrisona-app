import { useRef, useState } from 'react'
import { PiPlusBold, PiWarningFill } from 'react-icons/pi'
import { saveGroupMode, useInvestigatorsStore } from '../../state/investigators.store'
import { canGainSanity, canLoseSanity, maxSanity, needsDecision } from '../../state/sanity-rules'
import { describePhase } from '../../shared/game-labels'
import type { Investigator } from '../../shared/types/investigation.types'
import type { InvestigatorData } from '../../shared/types/ipc'
import type { GroupSanityMode } from '../../shared/types/sanity.types'
import type { SanityEvent } from '../../shared/types/sanity.types'
import Modal from '../../shared/ui/modal/modal'
import BoutControls from '../madness'
import UndoLoss from '../sanity/UndoLoss'
import DeleteInvestigatorModal from './DeleteInvestigatorModal'
import InvestigatorFormModal from './InvestigatorFormModal'
import './investigators.css'

type OpenModal = { kind: 'create' | 'end-day' } | { kind: 'edit' | 'delete'; investigator: Investigator }

/** InvestigatorsPanel — as fichas do grupo, no modo Preparo. */
export default function InvestigatorsPanel({ investigationId }: { investigationId: number }) {
  const { investigators, groupMode, addInvestigator, removeInvestigator, editInvestigator, dispatchSanity } =
    useInvestigatorsStore()
  const [isModeSaved, setIsModeSaved] = useState(true)
  const [modal, setModal] = useState<OpenModal | null>(null)
  const addButton = useRef<HTMLButtonElement>(null)
  const close = () => setModal(null)
  const addInvestigatorButton = (
    <button ref={addButton} type="button" className="is-primary" onClick={() => setModal({ kind: 'create' })}>
      <PiPlusBold aria-hidden="true" />Novo investigador
    </button>
  )

  const changeMode = (mode: GroupSanityMode) => {
    saveGroupMode(mode).then(
      () => setIsModeSaved(true),
      (cause: unknown) => {
        console.error('[InvestigatorsPanel]', cause)
        setIsModeSaved(false)
      }
    )
  }

  const create = async (data: InvestigatorData) =>
    addInvestigator(await window.api.createInvestigator({ investigation_id: investigationId, ...data }))

  const remove = async (id: number) => {
    await window.api.deleteInvestigator(id)
    removeInvestigator(id)
  }

  return (
    <div className="investigators">
      {investigators.length > 0 && (
        <div className="investigators-bar">
          {addInvestigatorButton}
          <label>
            O som segue{' '}
            <select value={groupMode} onChange={(e) => changeMode(e.target.value as GroupSanityMode)}>
              <option value="average">a média do grupo</option>
              <option value="worst">quem está pior</option>
            </select>
          </label>
          <UndoLoss mode="prep" />
          <button type="button" onClick={() => setModal({ kind: 'end-day' })}>Encerrar o dia de jogo</button>
        </div>
      )}

      {!isModeSaved && (
        <p className="message is-error" role="alert">A escolha está valendo, mas não foi salva. Ao reabrir o app, volta a anterior.</p>
      )}

      {investigators.length === 0 ? (
        <div className="empty-state">
          <p>Cadastre o grupo para a trilha acompanhar a Sanidade. Cada mudança é salva na hora.</p>
          {addInvestigatorButton}
        </div>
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
      {modal?.kind === 'end-day' && (
        <Modal title="Encerrar o dia de jogo?" onClose={close}>
          <p>
            A conta do dia recomeça para todo o grupo: a Sanidade de agora passa a ser a do início do dia, e a perda do
            dia volta a zero. É dela que sai a insanidade indefinida, ao perder um quinto em um dia.
          </p>
          <p>A Sanidade e os surtos não mudam. Não dá para desfazer.</p>
          <div className="actions">
            <button type="button" onClick={close}>Cancelar</button>
            <button
              type="button"
              className="is-primary"
              onClick={() => {
                investigators.forEach(({ id }) => dispatchSanity(id, { type: 'day_ended' }))
                close()
              }}
            >
              Encerrar o dia
            </button>
          </div>
        </Modal>
      )}
      {modal?.kind === 'edit' && (
        <InvestigatorFormModal
          investigator={modal.investigator}
          onEdit={(edit) => editInvestigator(modal.investigator.id, edit)}
          onClose={close}
        />
      )}
      {modal?.kind === 'delete' && (
        <DeleteInvestigatorModal
          investigator={modal.investigator}
          onConfirm={() => remove(modal.investigator.id)}
          onDeleted={() => addButton.current?.focus()}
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
  const sheet = useRef<HTMLLIElement>(null)
  const isDead = status === 'dead'
  const isUrgent = !isDead && needsDecision(mind)
  const max = maxSanity(mind.mythos)

  const change = (event: SanityEvent) => {
    dispatch(id, event)
    // The button may be off now, and would take the focus with it
    setTimeout(() => {
      if (document.activeElement === document.body) sheet.current?.querySelector<HTMLElement>('.bout-controls')?.focus()
    })
  }

  return (
    <li ref={sheet} className={`sheet ${isDead ? 'is-dead' : ''}`}>
      <div className="sheet-heading">
        <div>
          <h3>{name}</h3>
          <p className="sheet-player">Jogador: {player}</p>
        </div>
        <p className="sheet-sanity numeric">
          <strong>{sanity}</strong> de {max}
        </p>
      </div>
      <meter min={0} max={99} value={sanity} aria-label={`Sanidade de ${name}`} />
      <dl className="sheet-facts numeric">
        <div><dt>Perícia Mythos</dt><dd>{mind.mythos}</dd></div>
        <div><dt>Início do dia</dt><dd>{mind.dayStart}</dd></div>
        <div><dt>Perda do dia</dt><dd>{mind.dayLoss}</dd></div>
      </dl>
      <div className="sheet-buttons">
        <button type="button" aria-label={`${name} perde 1`} disabled={isDead || !canLoseSanity(mind)} onClick={() => change({ type: 'sanity_lost', amount: 1 })}>−1</button>
        <button type="button" aria-label={`${name} perde 5`} disabled={isDead || !canLoseSanity(mind)} onClick={() => change({ type: 'sanity_lost', amount: 5 })}>−5</button>
        <button type="button" aria-label={`${name} ganha 1`} disabled={isDead || !canGainSanity(mind)} onClick={() => change({ type: 'sanity_gained', amount: 1 })}>+1</button>
        <button type="button" className="sheet-edit" aria-label={`Editar ${name}`} onClick={onEdit}>Editar</button>
        <button type="button" className="is-quiet is-danger" aria-label={`Excluir ${name}`} onClick={onDelete}>Excluir</button>
      </div>
      <div className={`sheet-mind ${isUrgent ? 'is-urgent' : ''}`}>
        <p>{isUrgent && <PiWarningFill aria-hidden="true" />}{isDead ? 'Morto' : describePhase(mind.phase)}</p>
        <BoutControls investigator={investigator} mode="prep" />
      </div>
    </li>
  )
}
