import { useRef, useState } from 'react'
import type { ReactNode } from 'react'
import { PiCopyFill, PiLightningFill, PiListNumbersBold, PiMusicNotesFill, PiPlayFill, PiPlusBold, PiStopFill, PiWavesBold } from 'react-icons/pi'
import { useAudioStore } from '../../state/audio.store'
import { useMythosStore } from '../../state/mythos.store'
import { usePlaylistsStore } from '../../state/playlists.store'
import { useScenesStore } from '../../state/scenes.store'
import { hasMythosLevel, musicSourceOf, MYTHOS_LEVELS } from '../../state/continuous-scene'
import { hasCue } from '../../state/scene-rules'
import { isPlayableScene } from '../../state/session-loadout'
import { mythosName, MYTHOS_NUMERALS } from '../../shared/game-labels'
import { SESSION_SHORTCUTS } from '../../shared/shortcuts'
import type { Asset, ContinuousScene, Scene, SequentialScene } from '../../shared/types/investigation.types'
import MissingBadge from '../../shared/ui/missing-badge/missing-badge'
import { sceneCover } from './button-cover'
import CoverBackdrop from './CoverBackdrop'
import ConfirmDeleteModal from './ConfirmDeleteModal'
import MoveButtons from './MoveButtons'
import SceneFormModal from './SceneFormModal'
import { describeStep, formatSeconds, levelsLabel } from './scene-form'
import { cancelScene, goScene, refreshAtmosphere, strikeSting, toggleScene, useAtmosphere, useSceneError, useScenePlayer } from './scene-player'
import { useLoadout } from './useLoadout'
import { t, tn } from '../../shared/i18n'
import { useLocale } from '../../shared/i18n/use-locale'
import './decks.css'

type OpenModal = { kind: 'create' } | { kind: 'edit' | 'delete'; scene: Scene }

const FILTERS = {
  live: (scene: Scene) => scene.show_in_live === 1,
  all: () => true,
  continuous: (scene: Scene) => scene.kind === 'continuous',
  sequential: (scene: Scene) => scene.kind === 'sequential'
}
type Filter = keyof typeof FILTERS
const FILTER_ORDER: Filter[] = ['live', 'all', 'continuous', 'sequential']

/** ScenesPanel — as cenas da investigação, no modo Preparo. */
export default function ScenesPanel() {
  useLocale()
  const { investigationId, status, scenes, load, add, update, duplicate, remove, setInLive, swap } = useScenesStore()
  const { scenes: inLive } = useLoadout()
  const sceneError = useSceneError()
  const [hasFailed, setHasFailed] = useState(false)
  const [filter, setFilter] = useState<Filter>('all')
  const [modal, setModal] = useState<OpenModal | null>(null)
  const addButton = useRef<HTMLButtonElement>(null)
  const close = () => setModal(null)
  const isEmpty = status === 'ready' && scenes.length === 0
  const visible = scenes.filter(FILTERS[filter])
  const addSceneButton = (
    <button ref={addButton} type="button" className="is-primary" onClick={() => setModal({ kind: 'create' })}>
      <PiPlusBold aria-hidden="true" />{t('sounds.newScene')}
    </button>
  )

  const attempt = (change: Promise<unknown>) => {
    setHasFailed(false)
    change.catch((cause: unknown) => {
      console.error('[Scenes]', cause)
      setHasFailed(true)
    })
  }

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
          <div className="segments" role="group" aria-label={t('scenes.filter')}>
            {FILTER_ORDER.map((id) => (
              <button key={id} type="button" data-ui-sound="small" aria-pressed={filter === id} onClick={() => setFilter(id)}>
                {t(`scenes.filter_${id}`)} <span className="numeric">{scenes.filter(FILTERS[id]).length}</span>
              </button>
            ))}
          </div>
          <p className="hint">{t('scenes.listHint')}</p>
        </div>
      )}
      {sceneError && <p className="message is-error" role="alert">{sceneError}</p>}
      {hasFailed && <p className="message is-error" role="alert">{t('scenes.changeFailed')}</p>}
      {isEmpty && (
        <div className="empty-state">
          <p>{t('sounds.noScenesPrep')}</p>
          {addSceneButton}
        </div>
      )}
      {!isEmpty && status === 'ready' && visible.length === 0 && <p className="hint">{t('scenes.noneInFilter')}</p>}
      <ul className="deck-list">
        {visible.map((scene, index) => (
          <SceneCard
            key={scene.id}
            scene={scene}
            hotkey={SESSION_SHORTCUTS.scenes.keys[inLive.findIndex(({ id }) => id === scene.id)]}
            index={index}
            count={visible.length}
            onMove={(step) => attempt(swap(scene.id, visible[index + step].id))}
            onShow={(isShown) => attempt(setInLive(scene.id, isShown))}
            onDuplicate={() => attempt(duplicate(scene.id))}
            onEdit={() => setModal({ kind: 'edit', scene })}
            onDelete={() => setModal({ kind: 'delete', scene })}
          />
        ))}
      </ul>

      {modal?.kind === 'create' && <SceneFormModal onSave={add} onClose={close} />}
      {modal?.kind === 'edit' && (
        <SceneFormModal scene={modal.scene} onSave={async (data) => refreshAtmosphere(modal.scene.id, await update(modal.scene.id, data))} onClose={close} />
      )}
      {modal?.kind === 'delete' && (
        <ConfirmDeleteModal
          title={t('sounds.deleteSceneTitle')}
          onConfirm={async () => {
            await remove(modal.scene.id)
            if (useScenePlayer.getState().running?.scene.id === modal.scene.id) cancelScene()
            refreshAtmosphere(modal.scene.id, null)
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

type SceneCardProps = {
  scene: Scene
  /** Its key in Ao Vivo. */
  hotkey: string | undefined
  index: number
  count: number
  onMove: (step: -1 | 1) => void
  onShow: (isShown: boolean) => void
  onDuplicate: () => void
  onEdit: () => void
  onDelete: () => void
}

function SceneCard({ scene, hotkey, index, count, onMove, onShow, onDuplicate, onEdit, onDelete }: SceneCardProps) {
  const { id, name, kind, notes } = scene
  const assets = useAudioStore((s) => s.assets)
  const playlists = usePlaylistsStore((s) => s.playlists)
  const running = useScenePlayer((s) => s.running)
  const isOn = useAtmosphere().scene?.id === id || running?.scene.id === id
  const isContinuous = kind === 'continuous'
  const isWaiting = running?.scene.id === id && running.run.status === 'waiting'

  return (
    <li className={`deck ${scene.show_in_live === 0 ? 'is-hidden-live' : ''}`}>
      <div className="deck-heading">
        <h3>{name}</h3>
        <MoveButtons name={name} index={index} count={count} onMove={onMove} />
        <CoverBackdrop cover={sceneCover(scene, assets, playlists)} />
      </div>
      <p className="deck-facts">
        <span className="badge">{isContinuous ? <PiWavesBold aria-hidden="true" /> : <PiListNumbersBold aria-hidden="true" />}{t(`scenes.badge_${kind}`)}</span>
        <label className="deck-check">
          <input type="checkbox" aria-label={t('scenes.showInLiveNamed', { name })} checked={scene.show_in_live === 1} onChange={(e) => onShow(e.target.checked)} />
          {t('scenes.inLive')}
        </label>
        {hotkey && <kbd>{hotkey}</kbd>}
      </p>
      {notes && <p className="deck-notes">{notes}</p>}
      {isContinuous ? <AtmosphereSummary scene={scene} isOn={isOn} /> : <StepList scene={scene} />}
      <div className="deck-buttons">
        <button type="button" aria-label={t(isOn ? (isContinuous ? 'scenes.stopNamed' : 'sounds.cancelNamed') : 'sounds.testNamed', { name })} disabled={!isOn && !isPlayableScene(scene)} onClick={() => toggleScene(scene)}>
          {isOn ? <PiStopFill aria-hidden="true" /> : <PiPlayFill aria-hidden="true" />}
          {t(isOn ? (isContinuous ? 'scenes.stop' : 'sounds.cancel') : 'sounds.test')}
        </button>
        {scene.kind === 'sequential' && hasCue(scene.steps) && (
          <button type="button" className={isWaiting ? 'is-primary' : ''} aria-label={t('sounds.goNamed', { name })} disabled={!isWaiting} onClick={goScene}>GO</button>
        )}
        <button type="button" aria-label={t('sounds.editNamed', { name })} onClick={onEdit}>{t('sounds.edit')}</button>
        <button type="button" className="is-icon" aria-label={t('scenes.duplicateNamed', { name })} title={t('scenes.duplicate')} onClick={onDuplicate}><PiCopyFill aria-hidden="true" /></button>
        <button type="button" className="is-quiet is-danger" aria-label={t('sounds.deleteNamed', { name })} onClick={onDelete}>{t('sounds.delete')}</button>
      </div>
      {isContinuous && isOn && <LevelTest name={name} />}
    </li>
  )
}

/** Changes the Mythos Meter from the card, to hear what the scene does at each level. Last, so that no button moves. */
function LevelTest({ name }: { name: string }) {
  const current = useMythosStore((s) => s.level)
  const dispatch = useMythosStore((s) => s.dispatch)
  return (
    <div className="deck-test">
      <span aria-hidden="true">{t('scenes.testLevel')}</span>
      <div className="segments" role="group" aria-label={t('scenes.testLevelOf', { name })}>
        {MYTHOS_LEVELS.map((level) => (
          <button key={level} type="button" aria-pressed={current === level} aria-label={t('scenes.testLevelNamed', { numeral: MYTHOS_NUMERALS[level], name: mythosName(level) })} onClick={() => dispatch({ type: 'level_set', level })}>
            {MYTHOS_NUMERALS[level]}
          </button>
        ))}
      </div>
    </div>
  )
}

function StepList({ scene: { id, steps } }: { scene: SequentialScene }) {
  const assets = useAudioStore((s) => s.assets)
  const scenes = useScenesStore((s) => s.scenes)
  const running = useScenePlayer((s) => s.running)
  const run = running?.scene.id === id ? running.run : null
  if (steps.length === 0) return <p className="hint">{t('sounds.sceneWithoutSteps')}</p>
  return (
    <ol className="deck-items">
      {steps.map((step, index) => (
        <li key={index} aria-current={run?.next === index || undefined}>
          <span className="deck-item-name">
            {describeStep(step, assets, scenes)}{' '}
            {'asset_id' in step && isMissing(assets, step.asset_id) && <MissingBadge />}
          </span>
          {step.delay_ms > 0 && <span className="scene-wait">{t('sounds.after', { seconds: formatSeconds(step.delay_ms) })}</span>}
        </li>
      ))}
    </ol>
  )
}

const isMissing = (assets: readonly Asset[], id: number) => assets.some((asset) => asset.id === id && asset.missing_flag === 1)

/** The name, and the levels when it is not heard at all of them. */
function withLevels(title: string, mask: number): string {
  const levels = levelsLabel(mask)
  return levels ? `${title} (${levels})` : title
}

/** What an atmosphere puts on. While it plays, each of its stings can be struck. */
function AtmosphereSummary({ scene, isOn }: { scene: ContinuousScene; isOn: boolean }) {
  const assets = useAudioStore((s) => s.assets)
  const playlists = usePlaylistsStore((s) => s.playlists)
  const level = useMythosStore((s) => s.level)
  if (!isPlayableScene(scene)) return <p className="hint">{t('scenes.emptyContinuous')}</p>
  const { playlist_id, music_asset_id, mythos_level, sting_min_interval_s: min, sting_max_interval_s: max } = scene
  const nameOf = (id: number) => assets.find((asset) => asset.id === id)?.title ?? t('sounds.soundRemoved')
  const source = musicSourceOf(scene)
  const music = {
    stems: () => null,
    playlist: () => playlists.find(({ id }) => id === playlist_id)?.name,
    track: () => assets.find(({ id }) => id === music_asset_id)?.title,
    keep: () => null,
    silence: () => null
  }[source]()
  const layers = scene.ambience_layers.filter(({ enabled }) => enabled === 1)
  const stings = scene.stings.filter(({ enabled }) => enabled === 1)
  const stems = source === 'stems' ? scene.music_stems.filter(({ enabled }) => enabled === 1) : []
  const chips = (label: string, list: typeof layers, icon: ReactNode) => list.length > 0 && (
    <ul className="deck-chips" aria-label={label}>
      {list.map(({ asset_id, levels_mask }) => (
        <li key={asset_id} className="badge">{icon}{withLevels(nameOf(asset_id), levels_mask)}{isMissing(assets, asset_id) && <MissingBadge />}</li>
      ))}
    </ul>
  )
  return (
    <div className="deck-summary">
      <p>
        {source === 'stems'
          ? t('scenes.summaryStems')
          : music === null ? t(source === 'silence' ? 'scenes.summarySilence' : 'scenes.summaryKeep') : t('scenes.summaryMusic', { name: music ?? t('scenes.summaryGone') })}
        {music_asset_id !== null && isMissing(assets, music_asset_id) && <> <MissingBadge /></>}
        {mythos_level !== null && <>. {t('scenes.summaryLevel', { numeral: MYTHOS_NUMERALS[mythos_level] })}</>}
        {source === 'stems' && scene.replaces_mythos_layers === 1 && <>. {t('scenes.summaryReplaces')}</>}
      </p>
      {chips(t('scenes.summaryStems'), stems, <PiMusicNotesFill aria-hidden="true" />)}
      {chips(t('scenes.layers'), layers, <PiWavesBold aria-hidden="true" />)}
      {stings.length > 0 && (
        <>
          <p>
            {t('scenes.summaryStings', { stings: tn('scenes.stingCount', stings.length), min, max })}
            {scene.sting_mythos_scale === 1 && <>. {t('scenes.summaryScales')}</>}
          </p>
          <ul className="deck-chips" aria-label={t('scenes.stings')}>
            {stings.map(({ asset_id, levels_mask }) => {
              const title = nameOf(asset_id)
              const levels = levelsLabel(levels_mask)
              return (
                <li key={asset_id}>
                  <button type="button" className="deck-sting" disabled={!isOn || !hasMythosLevel(levels_mask, level)} title={t('scenes.strikeTitle')} aria-label={levels ? tn('scenes.strikeAtLevels', levels_mask & (levels_mask - 1) ? 2 : 1, { title, levels }) : t('scenes.strikeNamed', { title })} onClick={() => strikeSting(asset_id)}>
                    <PiLightningFill aria-hidden="true" />{withLevels(title, levels_mask)}{isMissing(assets, asset_id) && <MissingBadge />}
                  </button>
                </li>
              )
            })}
          </ul>
        </>
      )}
    </div>
  )
}
