import { useSyncExternalStore } from 'react'
import { create } from 'zustand'
import { AssetPlayer } from '../../audio/AssetPlayer'
import { AudioEngine } from '../../audio/AudioEngine'
import { ContinuousScenePlayer } from '../../audio/ContinuousScenePlayer'
import type { LiveMix } from '../../state/continuous-scene'
import type { ContinuousSceneState } from '../../audio/ContinuousScenePlayer'
import { missingFileMessage } from '../../shared/missing-file'
import { useAudioStore } from '../../state/audio.store'
import { useMythosStore } from '../../state/mythos.store'
import { createSceneRunner } from '../../state/scene-runner'
import type { RunningScene, StepTiming } from '../../state/scene-runner'
import { useScenesStore } from '../../state/scenes.store'
import { usePlaylistsStore } from '../../state/playlists.store'
import { stepAccepts } from '../../state/scene-rules'
import type { Asset, ContinuousScene, Scene, SceneStep, SequentialScene } from '../../shared/types/investigation.types'
import { useInvestigationStore } from '../investigations/investigation.store'
import { useSessionLogStore } from '../investigations/session-log.store'
import { playlistSource } from './playlist-playback'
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

/** The files tell whether it is gone. */
async function failSound(scene: Scene, asset: Asset, cause: unknown): Promise<void> {
  await useAudioStore.getState().checkFiles()
  const isMissing = findAsset(asset.id)?.missing_flag === 1
  fail(scene, () => (isMissing ? missingFileMessage(asset.title) : t('sounds.sceneFailed', { title: asset.title })), cause)
}

let isStoppingAll = false
/** A canceled scene must not leave the table in the silence that it made. */
let hasMadeVacuum = false

function performOnAsset(kind: SceneStep['kind'], asset: Asset, timing: StepTiming, scene: SequentialScene): void {
  if (kind === 'loop_stop') return AssetPlayer.stopLoop(asset.id)
  const playing = kind === 'effect' ? AssetPlayer.fire(asset, timing) : AssetPlayer.startLoop(asset)
  playing.catch((cause: unknown) => void failSound(scene, asset, cause))
}

function perform(step: SceneStep, timing: StepTiming, scene: SequentialScene): void {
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
    case 'atmosphere': {
      const target = useScenesStore.getState().scenes.find(({ id }) => id === step.scene_id)
      if (target?.kind !== 'continuous') return fail(scene, () => t('sounds.sceneTargetGone'))
      // One that is already on goes on, with the mix of the Keeper
      if (ContinuousScenePlayer.getState().scene?.id === target.id) return
      if (target.mythos_level !== null) hasMadeVacuum = false
      return startAtmosphere(target)
    }
    case 'cue':
      return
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

/** Only the sequence of steps: the atmosphere goes on. */
export const cancelScene = runner.cancel

/** Takes the sequence out of the cue where it waits. At any other moment it does nothing. */
export const goScene = runner.go

export function useAtmosphere(): ContinuousSceneState {
  return useSyncExternalStore(ContinuousScenePlayer.subscribe, ContinuousScenePlayer.getState)
}

export const stopAtmosphere = (): void => ContinuousScenePlayer.stop()

/** Only what is heard now: the scene stays as it was saved. */
export const remixAtmosphere = (change: Partial<LiveMix>): void => ContinuousScenePlayer.remix(change)

/** Escape: the sequence that runs over the atmosphere goes first. */
export function cancelNewestScene(): void {
  if (useScenePlayer.getState().running) cancelScene()
  else stopAtmosphere()
}

function startAtmosphere(scene: ContinuousScene): void {
  ContinuousScenePlayer.play(scene, {
    find: findAsset,
    playlist: (id) => (usePlaylistsStore.getState().playlists.some((playlist) => playlist.id === id) ? playlistSource(id) : undefined),
    onError: (asset, cause) => void failSound(scene, asset, cause)
  }, scene.mythos_level ?? useMythosStore.getState().level)
  // After it, for the scene before not to follow a level that is not its own
  if (scene.mythos_level !== null) useMythosStore.getState().dispatch({ type: 'level_set', level: scene.mythos_level })
}

/** Starts a scene of either kind, unless it is already on. A sequence runs over the atmosphere; an atmosphere takes the place of the one before. */
export function playScene(scene: Scene): void {
  if (useScenePlayer.getState().running?.scene.id === scene.id || ContinuousScenePlayer.getState().scene?.id === scene.id) return
  if (scene.kind === 'continuous') {
    useScenePlayer.setState({ error: null })
    return startAtmosphere(scene)
  }
  runner.start(scene).catch((cause: unknown) => fail(scene, () => t('sounds.sceneStartFailed', { name: scene.name }), cause))
}

/** Starts a scene, or stops it if it is already on. */
export function toggleScene(scene: Scene): void {
  if (useScenePlayer.getState().running?.scene.id === scene.id) return cancelScene()
  if (ContinuousScenePlayer.getState().scene?.id === scene.id) return stopAtmosphere()
  playScene(scene)
}

/** Stops one scene and leaves the other going, or both without an id. A scene that is not on stops nothing. */
export function stopScene(id?: number): void {
  if (id === undefined || useScenePlayer.getState().running?.scene.id === id) cancelScene()
  if (id === undefined || ContinuousScenePlayer.getState().scene?.id === id) stopAtmosphere()
}

/** What is heard follows a scene that was saved. A scene that became a sequence, or was deleted, stops. */
export function refreshAtmosphere(id: number, saved: Scene | null): void {
  if (ContinuousScenePlayer.getState().scene?.id !== id) return
  if (saved?.kind !== 'continuous') return stopAtmosphere()
  useScenePlayer.setState({ error: null })
  startAtmosphere(saved)
}

/** Strikes one sting of the atmosphere at once. Only these go to the timeline: the drawn ones would fill it. */
export function strikeSting(assetId?: number): void {
  const { scene } = ContinuousScenePlayer.getState()
  const struck = ContinuousScenePlayer.strikeNow(assetId)
  if (!scene || struck === null) return
  const payload = { sceneId: scene.id, name: scene.name, assetId: struck, title: findAsset(struck)?.title }
  useSessionLogStore.getState().addEntry(scene.investigation_id, 'continuous_scene_sting', payload)
}

// However it ends: by its button, with every sound, or with the session
let recorded: ContinuousScene | null = null
ContinuousScenePlayer.subscribe(() => {
  const { scene } = ContinuousScenePlayer.getState()
  const before = recorded
  recorded = scene
  if (scene?.id === before?.id) return
  const { addEntry } = useSessionLogStore.getState()
  if (scene) addEntry(scene.investigation_id, 'continuous_scene_started', { sceneId: scene.id, name: scene.name })
  else if (before) addEntry(before.investigation_id, 'continuous_scene_stopped', { sceneId: before.id, name: before.name })
})

// The button that stops every sound must not leave a scene that starts others
AssetPlayer.onStopAll(() => {
  if (!isStoppingAll) cancelScene()
})
