import { useId, useRef, useState } from 'react'
import type { FormEvent } from 'react'
import { useAudioStore } from '../../state/audio.store'
import { stepAccepts } from '../../state/scene-rules'
import { swapWithNeighbour } from '../../state/playlists.store'
import { SCENE_MAX_STEPS, SCENE_STEP_KINDS, TITLE_MAX_LENGTH } from '../../shared/types/investigation.types'
import type { Asset, Scene, SceneStepKind } from '../../shared/types/investigation.types'
import type { SceneData } from '../../shared/types/ipc'
import Modal from '../../shared/ui/modal/modal'
import AssetOptions from './AssetOptions'
import MoveButtons from './MoveButtons'
import { needsAsset, readDrafts, STEP_LABELS, toDraft } from './scene-form'
import type { StepDraft } from './scene-form'

type SceneFormModalProps = {
  /** Leave it out to create a new one. */
  scene?: Scene
  onSave: (data: SceneData) => Promise<void>
  onClose: () => void
}

const emptyStep = (key: number): StepDraft => ({ key, delay: '0', kind: 'effect', asset: '', level: '1' })

export default function SceneFormModal({ scene, onSave, onClose }: SceneFormModalProps) {
  const assets = useAudioStore((s) => s.assets)
  const [name, setName] = useState(scene?.name ?? '')
  const [drafts, setDrafts] = useState<StepDraft[]>(() =>
    scene && scene.steps.length > 0 ? scene.steps.map((step, key) => toDraft(step, key, assets)) : [emptyStep(0)]
  )
  const [problem, setProblem] = useState<string | null>(null)
  const [saving, setSaving] = useState(false)
  const nextKey = useRef(SCENE_MAX_STEPS)
  const id = useId()

  const edit = (key: number, change: Partial<StepDraft>) =>
    setDrafts((list) => list.map((draft) => (draft.key === key ? { ...draft, ...change } : draft)))

  const submit = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault()
    if (saving) return
    if (name.trim() === '') return setProblem('Dê um nome para a cena.')
    const result = readDrafts(drafts)
    if ('problem' in result) return setProblem(result.problem)
    setProblem(null)
    setSaving(true)
    try {
      await onSave({ name: name.trim(), steps: result.steps })
      onClose()
    } catch (cause) {
      console.error('[Scenes]', cause)
      setProblem('Não foi possível salvar no banco de dados. Tente de novo.')
      setSaving(false)
    }
  }

  return (
    <Modal title={scene ? 'Editar cena' : 'Nova cena'} onClose={onClose}>
      <form className="deck-form scene-form" onSubmit={(e) => void submit(e)} noValidate>
        <label htmlFor={`${id}-name`}>Nome</label>
        <input id={`${id}-name`} type="text" value={name} maxLength={TITLE_MAX_LENGTH} autoComplete="off" onChange={(e) => setName(e.target.value)} />
        <p className="session-hint">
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
              onEdit={(change) => edit(draft.key, change)}
              onMove={(step) => setDrafts((list) => swapWithNeighbour(list, index, step) ?? list)}
              onRemove={() => setDrafts((list) => list.filter(({ key }) => key !== draft.key))}
            />
          ))}
        </ol>
        <button
          type="button"
          className="scene-add"
          disabled={drafts.length >= SCENE_MAX_STEPS}
          onClick={() => {
            const key = nextKey.current++
            setDrafts((list) => [...list, emptyStep(key)])
          }}
        >
          + Adicionar passo
        </button>
        {problem && <p className="session-error" role="alert">{problem}</p>}
        <div className="deck-form-actions">
          <button type="button" onClick={onClose}>Cancelar</button>
          <button type="submit" className="is-primary" disabled={saving}>{scene ? 'Salvar' : 'Criar'}</button>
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
  onEdit: (change: Partial<StepDraft>) => void
  onMove: (step: -1 | 1) => void
  onRemove: () => void
}

function StepRow({ draft: { delay, kind, asset, level }, index, count, assets, onEdit, onMove, onRemove }: StepRowProps) {
  const step = `passo ${index + 1}`

  const changeKind = (next: SceneStepKind) => {
    const chosen = assets.find(({ id }) => String(id) === asset)
    onEdit({ kind: next, asset: chosen && stepAccepts(next, chosen.type) ? asset : '' })
  }

  return (
    <li>
      <label className="scene-delay">
        Espera{' '}
        <input type="text" inputMode="decimal" aria-label={`Espera do ${step}, em segundos`} value={delay} maxLength={7} autoComplete="off" onChange={(e) => onEdit({ delay: e.target.value })} />
        {' '}s
      </label>
      <select className="scene-kind" aria-label={`Ação do ${step}`} value={kind} onChange={(e) => changeKind(e.target.value as SceneStepKind)}>
        {SCENE_STEP_KINDS.map((option) => <option key={option} value={option}>{STEP_LABELS[option]}</option>)}
      </select>
      <span className="scene-target">
        {needsAsset(kind) && (
          <select aria-label={`Som do ${step}`} value={asset} onChange={(e) => onEdit({ asset: e.target.value })}>
            <option value="">Escolha o som</option>
            <AssetOptions assets={assets.filter(({ type }) => stepAccepts(kind, type))} />
          </select>
        )}
        {kind === 'level' && (
          <select aria-label={`Nível do ${step}`} value={level} onChange={(e) => onEdit({ level: e.target.value })}>
            {['1', '2', '3'].map((option) => <option key={option} value={option}>Nível {option}</option>)}
          </select>
        )}
      </span>
      <MoveButtons name={step} index={index} count={count} onMove={onMove} />
      <button type="button" aria-label={`Tirar ${step}`} onClick={onRemove}><span aria-hidden="true">✕</span></button>
    </li>
  )
}
