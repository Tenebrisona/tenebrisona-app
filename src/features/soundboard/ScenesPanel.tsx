import { useRef, useState } from 'react'
import { PiPlayFill, PiPlusBold, PiStopFill } from 'react-icons/pi'
import { useAudioStore } from '../../state/audio.store'
import { useScenesStore } from '../../state/scenes.store'
import type { SequentialScene } from '../../shared/types/investigation.types'
import MissingBadge from '../../shared/ui/missing-badge/missing-badge'
import ConfirmDeleteModal from './ConfirmDeleteModal'
import SceneFormModal from './SceneFormModal'
import { describeStep, formatSeconds } from './scene-form'
import { cancelScene, toggleScene, useSceneError, useScenePlayer } from './scene-player'
import { t } from '../../shared/i18n'
import { useLocale } from '../../shared/i18n/use-locale'
import './decks.css'

type OpenModal = { kind: 'create' } | { kind: 'edit' | 'delete'; scene: SequentialScene }

/** ScenesPanel — as cenas da investigação, no modo Preparo. */
export default function ScenesPanel() {
  useLocale()
  const { investigationId, status, scenes: all, load, add, update, remove } = useScenesStore()
  const scenes = all.filter((scene) => scene.kind === 'sequential')
  const assets = useAudioStore((s) => s.assets)
  const running = useScenePlayer((s) => s.running)
  const error = useSceneError()
  const [modal, setModal] = useState<OpenModal | null>(null)
  const addButton = useRef<HTMLButtonElement>(null)
  const close = () => setModal(null)
  const isEmpty = status === 'ready' && scenes.length === 0
  const addSceneButton = (
    <button ref={addButton} type="button" className="is-primary" onClick={() => setModal({ kind: 'create' })}>
      <PiPlusBold aria-hidden="true" />{t('sounds.newScene')}
    </button>
  )

  if (status === 'error') {
    return (
      <div className="message is-error" role="alert">
        <p>{t('sounds.scenesFailed')}</p>
        <button type="button" onClick={() => investigationId !== null && void load(investigationId)}>{t('common.retry')}</button>
      </div>
    )
  }

  return (
    <div className="decks">
      {!isEmpty && (
        <div className="decks-bar">
          {addSceneButton}
          <p className="hint">{t('sounds.sceneHint')}</p>
        </div>
      )}
      {error && <p className="message is-error" role="alert">{error}</p>}
      {isEmpty && (
        <div className="empty-state">
          <p>{t('sounds.noScenesPrep')}</p>
          {addSceneButton}
        </div>
      )}
      <ul className="deck-list">
        {scenes.map((scene) => {
          const { id, name, steps } = scene
          const run = running?.scene.id === id ? running.run : null
          return (
            <li key={id} className="deck">
              <div className="deck-heading"><h3>{name}</h3></div>
              {steps.length === 0 ? (
                <p className="hint">{t('sounds.sceneWithoutSteps')}</p>
              ) : (
                <ol className="deck-items">
                  {steps.map((step, index) => (
                    <li key={index} aria-current={run?.next === index || undefined}>
                      <span className="deck-item-name">
                        {describeStep(step, assets)}{' '}
                        {'asset_id' in step && assets.some(({ id, missing_flag }) => id === step.asset_id && missing_flag === 1) && (
                          <MissingBadge />
                        )}
                      </span>
                      {step.delay_ms > 0 && <span className="scene-wait">{t('sounds.after', { seconds: formatSeconds(step.delay_ms) })}</span>}
                    </li>
                  ))}
                </ol>
              )}
              <div className="deck-buttons">
                <button type="button" aria-label={t(run ? 'sounds.cancelNamed' : 'sounds.testNamed', { name })} disabled={steps.length === 0} onClick={() => toggleScene(scene)}>
                  {run ? <PiStopFill aria-hidden="true" /> : <PiPlayFill aria-hidden="true" />}
                  {t(run ? 'sounds.cancel' : 'sounds.test')}
                </button>
                <button type="button" aria-label={t('sounds.editNamed', { name })} onClick={() => setModal({ kind: 'edit', scene })}>{t('sounds.edit')}</button>
                <button type="button" className="is-quiet is-danger" aria-label={t('sounds.deleteNamed', { name })} onClick={() => setModal({ kind: 'delete', scene })}>{t('sounds.delete')}</button>
              </div>
            </li>
          )
        })}
      </ul>

      {modal?.kind === 'create' && <SceneFormModal onSave={add} onClose={close} />}
      {modal?.kind === 'edit' && (
        <SceneFormModal scene={modal.scene} onSave={(data) => update(modal.scene.id, data)} onClose={close} />
      )}
      {modal?.kind === 'delete' && (
        <ConfirmDeleteModal
          title={t('sounds.deleteSceneTitle')}
          onConfirm={async () => {
            await remove(modal.scene.id)
            if (useScenePlayer.getState().running?.scene.id === modal.scene.id) cancelScene()
          }}
          onDeleted={() => addButton.current?.focus()}
          onClose={close}
        >
          {t('sounds.deleteScene')}<strong>{modal.scene.name}</strong>{t('sounds.deleteSoundsStay')}
        </ConfirmDeleteModal>
      )}
    </div>
  )
}
