import { create } from 'zustand'
import { AssetPlayer } from '../../audio/AssetPlayer'
import { AudioEngine } from '../../audio/AudioEngine'
import { missingFileMessage } from '../../shared/missing-file'
import { useAudioStore } from '../../state/audio.store'
import { useMythosStore } from '../../state/mythos.store'
import { createSceneRunner } from '../../state/scene-runner'
import type { RunningScene, StepTiming } from '../../state/scene-runner'
import { stepAccepts } from '../../state/scene-rules'
import type { Asset, Scene, SceneStep } from '../../shared/types/investigation.types'
import { useInvestigationStore } from '../investigations/investigation.store'
import { useSessionLogStore } from '../investigations/session-log.store'
import { t } from '../../shared/i18n'

interface ScenePlayerState {
  running: RunningScene | null
  /** What went wrong in the last scene. The other steps go on. Read it with `sceneError`. */
  error: { investigationId: number; text: () => string } | null
}

export const useScenePlayer = create<ScenePlayerState>(() => ({ running: null, error: null }))

/** A sound may fail after another investigation was opened, and there it means nothing. */
export function sceneError({ error }: ScenePlayerState, investigationId: number | undefined): string | null {
  return error && error.investigationId === investigationId ? error.text() : null
}

export function useSceneError(): string | null {
  const investigationId = useInvestigationStore((s) => s.activeInvestigation?.id)
  return useScenePlayer((s) => sceneError(s, investigationId))
}

function fail(scene: Scene, text: () => string, cause?: unknown): void {
  console.error('[ScenePlayer]', text(), cause)
  useScenePlayer.setState({ error: { investigationId: scene.investigation_id, text } })
}

const findAsset = (id: number) => useAudioStore.getState().assets.find((asset) => asset.id === id)

let isStoppingAll = false
/** A canceled scene must not leave the table in the silence that it made. */
let hasMadeVacuum = false

function performOnAsset(kind: SceneStep['kind'], asset: Asset, timing: StepTiming, scene: Scene): void {
  if (kind === 'loop_stop') return AssetPlayer.stopLoop(asset.id)
  const playing = kind === 'effect' ? AssetPlayer.fire(asset, timing) : AssetPlayer.startLoop(asset)
  playing.catch(async (cause: unknown) => {
    await useAudioStore.getState().checkFiles()
    const isMissing = findAsset(asset.id)?.missing_flag === 1
    fail(scene, () => (isMissing ? missingFileMessage(asset.title) : t('sounds.sceneFailed', { title: asset.title })), cause)
  })
}

function perform(step: SceneStep, timing: StepTiming, scene: Scene): void {
  const { dispatch } = useMythosStore.getState()
  switch (step.kind) {
    case 'effect':
    case 'loop_start':
    case 'loop_stop': {
      const asset = findAsset(step.asset_id)
      if (!asset) return fail(scene, () => t('sounds.sceneSoundGone'))
      if (!stepAccepts(step.kind, asset.type)) {
        return fail(scene, () => t('sounds.sceneTypeChanged', { title: asset.title }))
      }
      return performOnAsset(step.kind, asset, timing, scene)
    }
    case 'stop_all':
      isStoppingAll = true
      AssetPlayer.stopAll()
      isStoppingAll = false
      return
    case 'level':
      hasMadeVacuum = false
      return dispatch({ type: 'level_set', level: step.level })
    case 'vacuum_on':
      hasMadeVacuum ||= !useMythosStore.getState().isVacuum
      return dispatch({ type: 'vacuum_started' })
    case 'vacuum_off':
      hasMadeVacuum = false
      return dispatch({ type: 'vacuum_ended' })
  }
}

const runner = createSceneRunner({
  now: () => AudioEngine.currentTime,
  prepare: async ({ steps }) => {
    await AudioEngine.resume()
    // The effects of the first instant are loaded by their own steps
    const later = steps.slice(1).flatMap((step) => (step.kind === 'effect' ? findAsset(step.asset_id) ?? [] : []))
    for (const asset of new Set(later)) if (stepAccepts('effect', asset.type)) void AssetPlayer.warm(asset)
  },
  perform,
  onChange: (running) => useScenePlayer.setState({ running }),
  onStart: ({ id, investigation_id, name, steps }) => {
    hasMadeVacuum = false
    useScenePlayer.setState({ error: null })
    useSessionLogStore.getState().addEntry(investigation_id, 'scene_started', { sceneId: id, name, total: steps.length })
  },
  onCancel: ({ scene: { id, investigation_id, name }, run }) => {
    if (hasMadeVacuum) useMythosStore.getState().dispatch({ type: 'vacuum_ended' })
    const payload = { sceneId: id, name, done: run.next, total: run.steps.length }
    useSessionLogStore.getState().addEntry(investigation_id, 'scene_canceled', payload)
  }
})

export const cancelScene = runner.cancel

/** Starts a scene, or cancels it if it is already running. */
export function toggleScene(scene: Scene): void {
  if (useScenePlayer.getState().running?.scene.id === scene.id) return cancelScene()
  playScene(scene)
}

/** Does nothing if it is already running. */
export function playScene(scene: Scene): void {
  if (useScenePlayer.getState().running?.scene.id === scene.id) return
  runner.start(scene).catch((cause: unknown) => fail(scene, () => t('sounds.sceneStartFailed', { name: scene.name }), cause))
}

// The button that stops every sound must not leave a scene that starts others
AssetPlayer.onStopAll(() => {
  if (!isStoppingAll) cancelScene()
})
