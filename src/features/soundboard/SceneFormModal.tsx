import { useId, useRef, useState } from 'react'
import type { FormEvent } from 'react'
import { flushSync } from 'react-dom'
import { PiListNumbersBold, PiPlusBold, PiWavesBold, PiXBold } from 'react-icons/pi'
import { selectLibrary, useAudioStore } from '../../state/audio.store'
import { stepAccepts } from '../../state/scene-rules'
import { useScenesStore } from '../../state/scenes.store'
import { swapWithNeighbour } from '../../state/playlists.store'
import { mythosName, MYTHOS_NUMERALS } from '../../shared/game-labels'
import { SCENE_MAX_STEPS, SCENE_NOTES_MAX_LENGTH, SCENE_STEP_KINDS, TITLE_MAX_LENGTH } from '../../shared/types/investigation.types'
import type { Asset, Scene, SceneKind, SceneStepKind } from '../../shared/types/investigation.types'
import type { SceneData } from '../../shared/types/ipc'
import Modal from '../../shared/ui/modal/modal'
import ContinuousFields from './ContinuousFields'
import { readContinuousDraft, toContinuousDraft } from './continuous-form'
import type { ContinuousDraft, ContinuousField } from './continuous-form'
import MoveButtons from './MoveButtons'
import SoundField from './SoundField'
import { needsAsset, offeredSounds, readDrafts, stepLabel, toDraft } from './scene-form'
import type { DraftProblem, StepDraft } from './scene-form'
import { t } from '../../shared/i18n'
import { useLocale } from '../../shared/i18n/use-locale'

type SceneFormModalProps = {
  /** Leave it out to create a new one. */
  scene?: Scene
  onSave: (data: SceneData) => Promise<unknown>
  onClose: () => void
}

type Problem = DraftProblem & { isName?: boolean; field?: ContinuousField }

const KINDS: { kind: SceneKind; Icon: typeof PiWavesBold }[] = [{ kind: 'continuous', Icon: PiWavesBold }, { kind: 'sequential', Icon: PiListNumbersBold }]

const emptyStep = (key: number): StepDraft => ({ key, delay: '0', kind: 'effect', asset: '', level: '1', scene: '' })

/** SceneFormModal — a scene of either kind. What was filled in for one stays while the Keeper looks at the other. */
export default function SceneFormModal({ scene, onSave, onClose }: SceneFormModalProps) {
  useLocale()
  const assets = useAudioStore((s) => s.assets)
  const offered = offeredSounds(assets, scene?.kind === 'sequential' ? scene : undefined)
  const library = selectLibrary(assets)
  const scenes = useScenesStore((s) => s.scenes)
  // Not itself, which may have been one until now
  const targets = scenes.filter(({ id, kind }) => kind === 'continuous' && id !== scene?.id)
  const [name, setName] = useState(scene?.name ?? '')
  const [notes, setNotes] = useState(scene?.notes ?? '')
  const [isLive, setIsLive] = useState(scene?.show_in_live !== 0)
  const [kind, setKind] = useState<SceneKind>(scene?.kind ?? 'continuous')
  const [atmosphere, setAtmosphere] = useState<ContinuousDraft>(() => toContinuousDraft(scene?.kind === 'continuous' ? scene : undefined, assets))
  const [drafts, setDrafts] = useState<StepDraft[]>(() =>
    scene?.kind === 'sequential' && scene.steps.length > 0 ? scene.steps.map((step, key) => toDraft(step, key, assets, scenes)) : [emptyStep(0)]
  )
  const [problem, setProblem] = useState<Problem | null>(null)
  const [saving, setSaving] = useState(false)
  const nextKey = useRef(SCENE_MAX_STEPS)
  const id = useId()

  const edit = (key: number, change: Partial<StepDraft>) =>
    setDrafts((list) => list.map((draft) => (draft.key === key ? { ...draft, ...change } : draft)))

  const stepId = (index: number, field: string) => `${id}-step-${index}-${field}`
  const refuse = (next: Problem) => {
    // The message takes its place first, so the field does not stop behind it
    flushSync(() => setProblem(next))
    const field = next.isName ? `${id}-name` : next.field ? `${id}-${next.field}` : next.at && stepId(next.at.step, next.at.field)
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
    if (name.trim() === '') return refuse({ problem: t('sounds.sceneNameMissing'), isName: true })
    const result = kind === 'continuous' ? readContinuousDraft(atmosphere) : readDrafts(drafts)
    if ('problem' in result) return refuse(result)
    setProblem(null)
    setSaving(true)
    try {
      const base = { name: name.trim(), notes: notes.trim(), show_in_live: isLive ? 1 : 0 } as const
      await onSave('steps' in result ? { ...base, kind: 'sequential', steps: result.steps } : { ...base, ...result.fields })
      onClose()
    } catch (cause) {
      console.error('[Scenes]', cause)
      setProblem({ problem: t('sounds.saveFailed') })
      setSaving(false)
    }
  }

  return (
    <Modal title={t(scene ? 'sounds.editScene' : 'sounds.newScene')} onClose={onClose}>
      <form className="deck-form scene-form" onSubmit={(e) => void submit(e)} noValidate>
        <div className="segments scene-kinds" role="group" aria-label={t('scenes.kind')}>
          {KINDS.map(({ kind: option, Icon }) => (
            <button
              key={option}
              type="button"
              aria-pressed={kind === option}
              onClick={() => {
                setProblem(null)
                setKind(option)
              }}
            >
              <Icon aria-hidden="true" />
              <span>{t(`scenes.kind_${option}`)} <span className="hint">{t(`scenes.kind_${option}Detail`)}</span></span>
            </button>
          ))}
        </div>
        <div className="field">
          <label htmlFor={`${id}-name`}>{t('sounds.name')}</label>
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
        <div className="field">
          <label htmlFor={`${id}-notes`}>{t('scenes.notes')}</label>
          <input id={`${id}-notes`} type="text" value={notes} maxLength={SCENE_NOTES_MAX_LENGTH} autoComplete="off" placeholder={t('scenes.notesHint')} onChange={(e) => setNotes(e.target.value)} />
        </div>
        <label className="deck-check">
          <input type="checkbox" checked={isLive} onChange={(e) => setIsLive(e.target.checked)} />
          {t('scenes.showInLive')}
        </label>
        {kind === 'continuous' ? (
          <ContinuousFields
            draft={atmosphere}
            sounds={library}
            idOf={(field) => `${id}-${field}`}
            invalid={problem?.field ? { field: problem.field, problemId: `${id}-problem` } : null}
            onEdit={(change) => {
              setProblem(null)
              setAtmosphere((now) => ({ ...now, ...change }))
            }}
          />
        ) : (
          <>
            <p className="hint">{t('sounds.delayHint')}</p>
            <ol className="deck-items scene-steps">
              {drafts.map((draft, index) => (
                <StepRow
                  key={draft.key}
                  draft={draft}
                  index={index}
                  count={drafts.length}
                  assets={offered}
                  targets={targets}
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
              <PiPlusBold aria-hidden="true" />{t('sounds.addStep')}
            </button>
          </>
        )}
        {problem && <p id={`${id}-problem`} className="message is-error" role="alert">{problem.problem}</p>}
        <div className="actions">
          <button type="button" data-ui-sound="small" onClick={onClose}>{t('common.cancel')}</button>
          <button type="submit" data-ui-sound="small" className="is-primary" disabled={saving}>{t(scene ? 'sounds.save' : 'sounds.createScene')}</button>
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
  /** The continuous scenes that a step may go to. */
  targets: Scene[]
  idOf: (field: string) => string
  invalid: { field: 'delay' | 'asset' | 'scene'; describedBy: string } | null
  onEdit: (change: Partial<StepDraft>) => void
  onMove: (step: -1 | 1) => void
  onRemove: () => void
}

function StepRow({ draft: { delay, kind, asset, level, scene }, index, count, assets, targets, idOf, invalid, onEdit, onMove, onRemove }: StepRowProps) {
  useLocale()
  const step = t('sounds.stepName', { number: index + 1 })
  const describe = (field: 'delay' | 'scene') => ({
    id: idOf(field),
    ...(invalid?.field === field && { 'aria-invalid': true, 'aria-describedby': invalid.describedBy })
  })

  const changeKind = (next: SceneStepKind) => {
    const chosen = assets.find(({ id }) => String(id) === asset)
    onEdit({ kind: next, asset: chosen && stepAccepts(next, chosen.type) ? asset : '' })
  }

  return (
    <li>
      {kind === 'cue' ? <span className="scene-delay is-cue">{t('sounds.cueWait')}</span> : <label className="scene-delay">
        {t('sounds.wait')}{' '}
        <input {...describe('delay')} type="text" inputMode="decimal" aria-label={t('sounds.waitLabel', { step })} value={delay} maxLength={7} autoComplete="off" onChange={(e) => onEdit({ delay: e.target.value })} />
        {' '}s
      </label>}
      <select className="scene-kind" aria-label={t('sounds.actionLabel', { step })} value={kind} onChange={(e) => changeKind(e.target.value as SceneStepKind)}>
        {SCENE_STEP_KINDS.map((option) => <option key={option} value={option}>{stepLabel(option)}</option>)}
      </select>
      <span className="scene-target">
        {needsAsset(kind) && (
          <SoundField
            id={idOf('asset')}
            label={t('sounds.soundLabel', { step })}
            sounds={assets.filter(({ type }) => stepAccepts(kind, type))}
            value={assets.find(({ id }) => String(id) === asset) ?? null}
            problemId={invalid?.field === 'asset' ? invalid.describedBy : undefined}
            onChange={({ id }) => onEdit({ asset: String(id) })}
          />
        )}
        {kind === 'cue' && <span className="hint">{t('sounds.cueHint')}</span>}
        {kind === 'atmosphere' && (
          <select {...describe('scene')} aria-label={t('sounds.sceneLabel', { step })} value={scene} onChange={(e) => onEdit({ scene: e.target.value })}>
            <option value="" disabled>{t(targets.length > 0 ? 'sounds.chooseScene' : 'sounds.noTargets')}</option>
            {targets.map(({ id, name }) => <option key={id} value={id}>{name}</option>)}
          </select>
        )}
        {kind === 'level' && (
          <select aria-label={t('sounds.levelLabel', { step })} value={level} onChange={(e) => onEdit({ level: e.target.value })}>
            {([1, 2, 3] as const).map((option) => <option key={option} value={option}>{t('sounds.levelOption', { numeral: MYTHOS_NUMERALS[option], name: mythosName(option) })}</option>)}
          </select>
        )}
      </span>
      <MoveButtons name={step} index={index} count={count} onMove={onMove} />
      <button type="button" id={idOf('remove')} className="is-icon" aria-label={t('sounds.removeNamed', { name: step })} onClick={onRemove}><PiXBold aria-hidden="true" /></button>
    </li>
  )
}
