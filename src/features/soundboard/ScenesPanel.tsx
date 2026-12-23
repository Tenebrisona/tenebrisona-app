import { useState } from 'react'
import { useAudioStore } from '../../state/audio.store'
import { useScenesStore } from '../../state/scenes.store'
import type { Scene } from '../../shared/types/investigation.types'
import ConfirmDeleteModal from './ConfirmDeleteModal'
import SceneFormModal from './SceneFormModal'
import { describeStep, formatSeconds } from './scene-form'
import { cancelScene, toggleScene, useScenePlayer } from './scene-player'
import './decks.css'

type OpenModal = { kind: 'create' } | { kind: 'edit' | 'delete'; scene: Scene }

/** ScenesPanel — as cenas da investigação, no modo Preparo. */
export default function ScenesPanel() {
  const { investigationId, status, scenes, load, add, update, remove } = useScenesStore()
  const assets = useAudioStore((s) => s.assets)
  const running = useScenePlayer((s) => s.running)
  const error = useScenePlayer((s) => s.error)
  const [modal, setModal] = useState<OpenModal | null>(null)
  const close = () => setModal(null)

  if (status === 'error') {
    return (
      <div className="session-error" role="alert">
        <p>Não foi possível ler as cenas. Isso não quer dizer que foram apagadas.</p>
        <button type="button" onClick={() => investigationId !== null && void load(investigationId)}>Tentar de novo</button>
      </div>
    )
  }

  return (
    <div className="decks">
      <div className="decks-bar">
        <button type="button" className="is-primary" onClick={() => setModal({ kind: 'create' })}>+ Nova cena</button>
        <p className="session-hint">Uma cena é um botão que toca vários passos em ordem. Testar também registra na linha do tempo.</p>
      </div>
      {error && <p className="session-error" role="alert">{error}</p>}
      {status === 'ready' && scenes.length === 0 && (
        <p className="session-hint">Nenhuma cena ainda. Exemplo: silêncio, 2 s, porta rangendo, passos, batida na madeira.</p>
      )}
      <ul className="deck-list">
        {scenes.map((scene) => {
          const { id, name, steps } = scene
          const run = running?.scene.id === id ? running.run : null
          return (
            <li key={id} className="deck">
              <div className="deck-heading"><h3>{name}</h3></div>
              {steps.length === 0 ? (
                <p className="session-hint">Sem passos: os sons que ela usava saíram da biblioteca.</p>
              ) : (
                <ol className="deck-items">
                  {steps.map((step, index) => (
                    <li key={index} aria-current={run?.next === index || undefined}>
                      <span className="deck-item-name">{describeStep(step, assets)}</span>
                      {step.delay_ms > 0 && <span className="scene-wait">após {formatSeconds(step.delay_ms)} s</span>}
                    </li>
                  ))}
                </ol>
              )}
              <div className="deck-buttons">
                <button type="button" aria-label={`${run ? 'Cancelar' : 'Testar'} ${name}`} disabled={steps.length === 0} onClick={() => toggleScene(scene)}>
                  <span aria-hidden="true">{run ? '■' : '▶'}</span> {run ? 'Cancelar' : 'Testar'}
                </button>
                <button type="button" aria-label={`Editar ${name}`} onClick={() => setModal({ kind: 'edit', scene })}>Editar</button>
                <button type="button" className="is-quiet-danger" aria-label={`Excluir ${name}`} onClick={() => setModal({ kind: 'delete', scene })}>Excluir</button>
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
          title="Excluir cena?"
          onConfirm={async () => {
            await remove(modal.scene.id)
            if (useScenePlayer.getState().running?.scene.id === modal.scene.id) cancelScene()
          }}
          onClose={close}
        >
          A cena <strong>{modal.scene.name}</strong> será apagada de vez. Os sons continuam no Liber Azathoth.
        </ConfirmDeleteModal>
      )}
    </div>
  )
}
