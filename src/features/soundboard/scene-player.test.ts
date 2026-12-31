import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { Asset, ContinuousScene, Investigation, SequentialScene } from '../../shared/types/investigation.types'

const { startLoop } = vi.hoisted(() => ({ startLoop: vi.fn<() => Promise<boolean>>() }))
const { stopLoop, fire, stopAllListeners } = vi.hoisted(() => ({
  stopLoop: vi.fn(), fire: vi.fn(async () => true), stopAllListeners: new Set<() => void>()
}))
vi.mock('../../audio/AssetPlayer', () => ({
  AssetPlayer: {
    startLoop, stopLoop, fire, warm: async () => {}, stopEffect: () => {}, stopStems: () => {}, stemsOf: () => [], clockOf: () => null, dropLoadingStems: () => {}, onStopAll: (listener: () => void) => stopAllListeners.add(listener),
    stopAll: () => stopAllListeners.forEach((listener) => listener())
  }
}))
vi.mock('../../audio/AudioEngine', () => ({ AudioEngine: { currentTime: 0, resume: async () => {} } }))
const { useAudioStore } = await import('../../state/audio.store')
const { useInvestigationStore } = await import('../investigations/investigation.store')
const { useMythosStore } = await import('../../state/mythos.store')
const { useSessionLogStore } = await import('../investigations/session-log.store')
const { ContinuousScenePlayer } = await import('../../audio/ContinuousScenePlayer')
const { useScenesStore } = await import('../../state/scenes.store')
const { cancelNewestScene, goScene, refreshAtmosphere, sceneError, stopScene, strikeSting, toggleScene, useScenePlayer } = await import('./scene-player')

const scene: SequentialScene = {
  id: 1, investigation_id: 1, name: 'Porão', notes: '', show_in_live: 1, position: 0, kind: 'sequential',
  steps: [{ kind: 'loop_start', asset_id: 7, delay_ms: 0 }]
}
const open = (id: number) => useInvestigationStore.getState().setActive({ id } as Investigation)
const shown = () => sceneError(useScenePlayer.getState(), useInvestigationStore.getState().activeInvestigation?.id)

beforeEach(() => {
  vi.spyOn(console, 'error').mockImplementation(() => {})
  vi.stubGlobal('window', { api: { logEvent: async () => {} } })
  useAudioStore.setState({ assets: [{ id: 7, title: 'Chuva', type: 'ambience' } as Asset] })
})
afterEach(() => {
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
})

it('shows what went wrong only in the investigation of the scene, even if it fails late', async () => {
  let failLoop: (cause: Error) => void = () => {}
  startLoop.mockReturnValue(new Promise((_, reject) => { failLoop = reject }))
  open(1)
  toggleScene(scene)
  await vi.waitFor(() => expect(startLoop).toHaveBeenCalled())
  open(2)
  failLoop(new Error('gone'))
  await vi.waitFor(() => expect(useScenePlayer.getState().error).not.toBeNull())
  expect(shown()).toBeNull()
  open(1)
  expect(shown()).toContain('"Chuva"')
})

describe('an atmosphere', () => {
  const harbor: ContinuousScene = {
    id: 2, investigation_id: 1, name: 'Cais', notes: '', show_in_live: 1, position: 1, kind: 'continuous', music_mode: 'keep', playlist_id: null,
    music_asset_id: null, music_volume: 1, use_music_stems: 0, music_stems: [], replaces_mythos_layers: 0, sting_mythos_scale: 0, spatial_stings: 0, mythos_level: 2, ambience_layers: [{ asset_id: 7, volume: 0.5, enabled: 1, levels_mask: 7 }],
    stings: [{ asset_id: 8, volume: 1, enabled: 1, levels_mask: 7 }], sting_min_interval_s: 10, sting_max_interval_s: 20, crossfade_ms: 1000
  }
  const steps = (kind: 'effect' | 'stop_all', delay_ms = 60_000): SequentialScene =>
    ({ ...scene, id: 3, steps: [kind === 'effect' ? { kind, asset_id: 8, delay_ms } : { kind, delay_ms }] })
  const active = () => ContinuousScenePlayer.getState().scene?.id ?? null
  const running = () => useScenePlayer.getState().running?.scene.id ?? null
  const addEntry = vi.fn()
  const logged = () => addEntry.mock.calls.map(([, type]) => type as string)

  beforeEach(() => {
    addEntry.mockReset()
    startLoop.mockReset().mockResolvedValue(true)
    useSessionLogStore.setState({ addEntry })
    useAudioStore.setState({ assets: [{ id: 7, title: 'Chuva', type: 'ambience' } as Asset, { id: 8, title: 'Sino', type: 'sfx' } as Asset] })
  })
  afterEach(() => {
    ContinuousScenePlayer.stop()
    useMythosStore.getState().dispatch({ type: 'reset' })
  })

  it('sets the level, and a sequence runs over it; Escape takes one at a time', () => {
    toggleScene(harbor)
    expect(useMythosStore.getState().level).toBe(2)
    toggleScene(steps('effect'))
    expect([active(), running()]).toEqual([2, 3])
    cancelNewestScene()
    expect([active(), running()]).toEqual([2, null])
    cancelNewestScene()
    expect(active()).toBeNull()
    expect(logged()).toEqual(['continuous_scene_started', 'scene_started', 'scene_canceled', 'continuous_scene_stopped'])
  })

  it('stops only the scene that was asked for, or both', () => {
    const start = () => { toggleScene(harbor); toggleScene(steps('effect')) }
    start()
    stopScene(99)
    expect([active(), running()]).toEqual([2, 3])
    stopScene(3)
    expect([active(), running()]).toEqual([2, null])
    toggleScene(steps('effect'))
    stopScene(2)
    expect([active(), running()]).toEqual([null, 3])
    toggleScene(harbor)
    stopScene()
    expect([active(), running()]).toEqual([null, null])
  })

  it('ends with the step that stops everything, and the sequence goes on', async () => {
    toggleScene(harbor)
    toggleScene({ ...steps('stop_all', 0), steps: [{ kind: 'stop_all', delay_ms: 0 }, { kind: 'effect', asset_id: 8, delay_ms: 60_000 }] })
    await vi.waitFor(() => expect(active()).toBeNull())
    expect(running()).toBe(3)
    cancelNewestScene()
  })

  it('records only the stings that the Keeper asks for', () => {
    strikeSting()
    expect(fire).not.toHaveBeenCalled()
    toggleScene(harbor)
    strikeSting(8)
    expect(fire).toHaveBeenCalledTimes(1)
    expect(addEntry).toHaveBeenLastCalledWith(1, 'continuous_scene_sting', { sceneId: 2, name: 'Cais', assetId: 8, title: 'Sino' })
  })

  it('follows what is saved while it plays, and stops when it is deleted', () => {
    refreshAtmosphere(2, harbor)
    expect(active()).toBeNull()
    toggleScene(harbor)
    refreshAtmosphere(2, { ...harbor, ambience_layers: [] })
    expect(stopLoop).toHaveBeenLastCalledWith(7, 1)
    refreshAtmosphere(2, null)
    expect(active()).toBeNull()
    expect(logged()).toEqual(['continuous_scene_started', 'continuous_scene_stopped'])
  })

  it('goes to another scene from a step, once the Keeper gives the GO', async () => {
    useScenesStore.setState({ scenes: [harbor, scene] })
    const go = (scene_id: number): SequentialScene => ({ ...scene, id: 3, steps: [{ kind: 'cue', delay_ms: 0 }, { kind: 'atmosphere', scene_id, delay_ms: 0 }, { kind: 'cue', delay_ms: 0 }] })
    toggleScene(go(2))
    await vi.waitFor(() => expect(useScenePlayer.getState().running?.run.status).toBe('waiting'))
    expect(active()).toBeNull()
    goScene()
    expect([active(), useMythosStore.getState().level, running()]).toEqual([2, 2, 3])
    // The sequence goes, and the atmosphere stays
    cancelNewestScene()
    expect([active(), running()]).toEqual([2, null])
    open(1)
    // The target became a sequence
    toggleScene(go(1))
    await vi.waitFor(() => expect(useScenePlayer.getState().running?.run.status).toBe('waiting'))
    goScene()
    expect(shown()).toContain('cena contínua')
    cancelNewestScene()
  })
})
