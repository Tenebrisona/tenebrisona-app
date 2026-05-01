import { useId, useState } from 'react'
import type { FormEvent } from 'react'
import { createMind, maxSanity, sanityReducer, statusOf } from '../../state/sanity-rules'
import type { Investigator } from '../../shared/types/investigation.types'
import type { InvestigatorData } from '../../shared/types/ipc'
import type { SanityEvent } from '../../shared/types/sanity.types'
import Modal from '../../shared/ui/modal/modal'

const NAME_MAX_LENGTH = 200

export interface InvestigatorEdit {
  player_name: string
  character_name: string
  isDead: boolean
  /** Corrections to apply to the mind, in order. */
  events: SanityEvent[]
}

type InvestigatorFormModalProps = {
  /** Leave it out to create a new one. */
  investigator?: Investigator
  onCreate?: (data: InvestigatorData) => Promise<void>
  onEdit?: (edit: InvestigatorEdit) => void
  onClose: () => void
}

type Field = 'character' | 'player' | 'sanity' | 'mythos'

const asPoints = (text: string) => (/^\d{1,2}$/.test(text.trim()) ? Number(text) : null)

export default function InvestigatorFormModal({ investigator, onCreate, onEdit, onClose }: InvestigatorFormModalProps) {
  const [character, setCharacter] = useState(investigator?.character_name ?? '')
  const [player, setPlayer] = useState(investigator?.player_name ?? '')
  const [sanity, setSanity] = useState(String(investigator?.sanity ?? ''))
  const [mythos, setMythos] = useState(String(investigator?.mind.mythos ?? 0))
  const [isDead, setIsDead] = useState(investigator?.status === 'dead')
  const [problem, setProblem] = useState<{ text: string; field?: Field } | null>(null)
  const [saving, setSaving] = useState(false)
  const id = useId()

  const refuse = (field: Field, text: string) => {
    setProblem({ field, text })
    document.getElementById(`${id}-${field}`)?.focus()
  }
  const describe = (field: Field) =>
    problem?.field === field ? { 'aria-invalid': true, 'aria-describedby': `${id}-problem` } : {}

  const submit = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault()
    if (saving) return
    const character_name = character.trim()
    const player_name = player.trim()
    const points = asPoints(sanity)
    const skill = asPoints(mythos)
    if (character_name === '') return refuse('character', 'Preencha o nome do personagem.')
    if (player_name === '') return refuse('player', 'Preencha o nome do jogador.')
    if (skill === null) return refuse('mythos', 'A perícia Mythos vai de 0 a 99.')
    if (points === null || points > maxSanity(skill)) {
      return refuse('sanity', `A Sanidade vai de 0 a ${maxSanity(skill)}: o máximo é 99 menos a perícia Mythos.`)
    }

    if (investigator) {
      const events: SanityEvent[] = []
      if (skill !== investigator.mind.mythos) events.push({ type: 'mythos_changed', mythos: skill })
      // The new skill may already have lowered the Sanity to the chosen value
      const mind = events.reduce(sanityReducer, investigator.mind)
      if (points !== mind.sanity) events.push({ type: 'sanity_corrected', sanity: points })
      onEdit?.({ character_name, player_name, isDead, events })
      onClose()
      return
    }

    setProblem(null)
    setSaving(true)
    const mind = createMind(points, skill)
    try {
      await onCreate?.({ character_name, player_name, status: statusOf(mind, isDead), mind })
      onClose()
    } catch (cause) {
      console.error('[Investigators]', cause)
      setProblem({ text: 'Não foi possível salvar no banco de dados. Tente de novo.' })
      setSaving(false)
    }
  }

  return (
    <Modal title={investigator ? 'Editar investigador' : 'Novo investigador'} onClose={onClose}>
      <form className="sheet-form" onSubmit={(e) => void submit(e)} noValidate>
        <div className="field">
          <label htmlFor={`${id}-character`}>Personagem</label>
          <input id={`${id}-character`} {...describe('character')} type="text" value={character} maxLength={NAME_MAX_LENGTH} autoComplete="off" onChange={(e) => setCharacter(e.target.value)} />
        </div>
        <div className="field">
          <label htmlFor={`${id}-player`}>Jogador</label>
          <input id={`${id}-player`} {...describe('player')} type="text" value={player} maxLength={NAME_MAX_LENGTH} autoComplete="off" onChange={(e) => setPlayer(e.target.value)} />
        </div>
        <div className="field">
          <label htmlFor={`${id}-sanity`}>Sanidade atual</label>
          <input id={`${id}-sanity`} {...describe('sanity')} type="text" inputMode="numeric" value={sanity} maxLength={2} autoComplete="off" onChange={(e) => setSanity(e.target.value)} />
        </div>
        <div className="field">
          <label htmlFor={`${id}-mythos`}>Perícia Mythos</label>
          <input id={`${id}-mythos`} {...describe('mythos')} type="text" inputMode="numeric" value={mythos} maxLength={2} autoComplete="off" onChange={(e) => setMythos(e.target.value)} />
        </div>
        <label className="sheet-check">
          <input type="checkbox" checked={isDead} onChange={(e) => setIsDead(e.target.checked)} />
          Morto
        </label>
        {investigator && (
          <p className="hint">Mudar a Sanidade por aqui é uma correção: não causa surto e recomeça a conta do dia.</p>
        )}
        {problem && <p id={`${id}-problem`} className="message is-error" role="alert">{problem.text}</p>}
        <div className="actions">
          <button type="button" onClick={onClose}>Cancelar</button>
          <button type="submit" className="is-primary" disabled={saving}>{investigator ? 'Salvar' : 'Cadastrar investigador'}</button>
        </div>
      </form>
    </Modal>
  )
}
