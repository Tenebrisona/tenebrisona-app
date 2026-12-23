import { useId, useRef, useState } from 'react'
import type { FormEvent } from 'react'
import { flushSync } from 'react-dom'
import { PiPlusBold, PiXBold } from 'react-icons/pi'
import { useAudioStore } from '../../state/audio.store'
import { stepAccepts } from '../../state/scene-rules'
import { swapWithNeighbour } from '../../state/playlists.store'
import { MYTHOS_LABELS } from '../../shared/game-labels'
import { SCENE_MAX_STEPS, SCENE_STEP_KINDS, TITLE_MAX_LENGTH } from '../../shared/types/investigation.types'
import type { Asset, Scene, SceneStepKind } from '../../shared/types/investigation.types'
import type { SceneData } from '../../shared/types/ipc'
import Modal from '../../shared/ui/modal/modal'
import AssetOptions from './AssetOptions'
import MoveButtons from './MoveButtons'
import { needsAsset, readDrafts, STEP_LABELS, toDraft } from './scene-form'
import type { DraftProblem, StepDraft } from './scene-form'

type SceneFormModalProps = {
  /** Leave it out to create a new one. */
  scene?: Scene
  onSave: (data: SceneData) => Promise<void>
  onClose: () => void
}

type Problem = DraftProblem & { isName?: boolean }

const emptyStep = (key: number): StepDraft => ({ key, delay: '0', kind: 'effect', asset: '', level: '1' })

export default function SceneFormModal({ scene, onSave, onClose }: SceneFormModalProps) {
  const assets = useAudioStore((s) => s.assets)
  const [name, setName] = useState(scene?.name ?? '')
  const [drafts, setDrafts] = useState<StepDraft[]>(() =>
    scene && scene.steps.length > 0 ? scene.steps.map((step, key) => toDraft(step, key, assets)) : [emptyStep(0)]
  )
  const [problem, setProblem] = useState<Problem | null>(null)
  const [saving, setSaving] = useState(false)
  const nextKey = useRef(SCENE_MAX_STEPS)
  const id = useId()

  const edit = (key: number, change: Partial<StepDraft>) =>
    setDrafts((list) => list.map((draft) => (draft.key === key ? { ...draft, ...change } : draft)))

  const stepId = (index: number, field: string) => `${id}-step-${index}-${field}`
  const refuse = (next: Problem) => {
    setProblem(next)
    const field = next.isName ? `${id}-name` : next.at && stepId(next.at.step, next.at.field)
    if (field) document.getElementById(field)?.focus()
  }
  const remove = (index: number, key: number) => {
    // The step takes its button away, and the focus goes to the one of its neighbour
    flushSync(() => {
      setProblem(null)
      setDrafts((list) => list.filter((draft) => draft.key !== key))
    })
    const next = document.getElementById(stepId(Math.min(index, drafts.length - 2), 'remove'))
    ;(next ?? document.getElementById(`${id}-add`))?.focus()
  }

  const submit = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault()
    if (saving) return
    if (name.trim() === '') return refuse({ problem: 'Dê um nome para a cena.', isName: true })
    const result = readDrafts(drafts)
    if ('problem' in result) return refuse(result)
    setProblem(null)
    setSaving(true)
    try {
      await onSave({ name: name.trim(), steps: result.steps })
      onClose()
    } catch (cause) {
      console.error('[Scenes]', cause)
      setProblem({ problem: 'Não foi possível salvar no banco de dados. Tente de novo.' })
      setSaving(false)
    }
  }

  return (
    <Modal title={scene ? 'Editar cena' : 'Nova cena'} onClose={onClose}>
      <form className="deck-form scene-form" onSubmit={(e) => void submit(e)} noValidate>
        <div className="field">
          <label htmlFor={`${id}-name`}>Nome</label>
          <input
            id={`${id}-name`}
            type="text"
            value={name}
            maxLength={TITLE_MAX_LENGTH}
            autoComplete="off"
            aria-invalid={problem?.isName}
            aria-describedby={problem?.isName ? `${id}-problem` : undefined}
            onChange={(e) => setName(e.target.value)}
          />
        </div>
        <p className="hint">
          A espera de cada passo começa no passo anterior. Durante o Vácuo, os efeitos também ficam em silêncio.
        </p>
        <ol className="deck-items scene-steps">
          {drafts.map((draft, index) => (
            <StepRow
              key={draft.key}
              draft={draft}
              index={index}
              count={drafts.length}
              assets={assets}
              idOf={(field) => stepId(index, field)}
              invalid={problem?.at?.step === index ? { field: problem.at.field, describedBy: `${id}-problem` } : null}
              onEdit={(change) => edit(draft.key, change)}
              onMove={(step) => setDrafts((list) => swapWithNeighbour(list, index, step) ?? list)}
              onRemove={() => remove(index, draft.key)}
            />
          ))}
        </ol>
        <button
          type="button"
          id={`${id}-add`}
          className="scene-add"
          disabled={drafts.length >= SCENE_MAX_STEPS}
          onClick={() => {
            const key = nextKey.current++
            setDrafts((list) => [...list, emptyStep(key)])
          }}
        >
          <PiPlusBold aria-hidden="true" />Adicionar passo
        </button>
        {problem && <p id={`${id}-problem`} className="message is-error" role="alert">{problem.problem}</p>}
        <div className="actions">
          <button type="button" onClick={onClose}>Cancelar</button>
          <button type="submit" className="is-primary" disabled={saving}>{scene ? 'Salvar' : 'Criar cena'}</button>
        </div>
      </form>
    </Modal>
  )
}

type StepRowProps = {
  draft: StepDraft
  index: number
  count: number
  assets: Asset[]
  idOf: (field: string) => string
  invalid: { field: 'delay' | 'asset'; describedBy: string } | null
  onEdit: (change: Partial<StepDraft>) => void
  onMove: (step: -1 | 1) => void
  onRemove: () => void
}

function StepRow({ draft: { delay, kind, asset, level }, index, count, assets, idOf, invalid, onEdit, onMove, onRemove }: StepRowProps) {
  const step = `passo ${index + 1}`
  const describe = (field: 'delay' | 'asset') => ({
    id: idOf(field),
    ...(invalid?.field === field && { 'aria-invalid': true, 'aria-describedby': invalid.describedBy })
  })

  const changeKind = (next: SceneStepKind) => {
    const chosen = assets.find(({ id }) => String(id) === asset)
    onEdit({ kind: next, asset: chosen && stepAccepts(next, chosen.type) ? asset : '' })
  }

  return (
    <li>
      <label className="scene-delay">
        Espera{' '}
        <input {...describe('delay')} type="text" inputMode="decimal" aria-label={`Espera do ${step}, em segundos`} value={delay} maxLength={7} autoComplete="off" onChange={(e) => onEdit({ delay: e.target.value })} />
        {' '}s
      </label>
      <select className="scene-kind" aria-label={`Ação do ${step}`} value={kind} onChange={(e) => changeKind(e.target.value as SceneStepKind)}>
        {SCENE_STEP_KINDS.map((option) => <option key={option} value={option}>{STEP_LABELS[option]}</option>)}
      </select>
      <span className="scene-target">
        {needsAsset(kind) && (
          <select {...describe('asset')} aria-label={`Som do ${step}`} value={asset} onChange={(e) => onEdit({ asset: e.target.value })}>
            <option value="">Escolha o som</option>
            <AssetOptions assets={assets.filter(({ type }) => stepAccepts(kind, type))} />
          </select>
        )}
        {kind === 'level' && (
          <select aria-label={`Nível do ${step}`} value={level} onChange={(e) => onEdit({ level: e.target.value })}>
            {Object.entries(MYTHOS_LABELS).map(([option, { numeral, name }]) => <option key={option} value={option}>{numeral}, {name}</option>)}
          </select>
        )}
      </span>
      <MoveButtons name={step} index={index} count={count} onMove={onMove} />
      <button type="button" id={idOf('remove')} className="is-icon" aria-label={`Tirar ${step}`} onClick={onRemove}><PiXBold aria-hidden="true" /></button>
    </li>
  )
}
