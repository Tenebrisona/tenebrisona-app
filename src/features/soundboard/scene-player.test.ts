import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import type { Asset, Investigation, SequentialScene } from '../../shared/types/investigation.types'

const { startLoop } = vi.hoisted(() => ({ startLoop: vi.fn<() => Promise<boolean>>() }))
vi.mock('../../audio/AssetPlayer', () => ({ AssetPlayer: { startLoop, onStopAll: () => {} } }))
vi.mock('../../audio/AudioEngine', () => ({ AudioEngine: { currentTime: 0, resume: async () => {} } }))
const { useAudioStore } = await import('../../state/audio.store')
const { useInvestigationStore } = await import('../investigations/investigation.store')
const { sceneError, toggleScene, useScenePlayer } = await import('./scene-player')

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
