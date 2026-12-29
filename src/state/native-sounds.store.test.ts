import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { loadAudio, settle, unloadAudio } from '../audio/testing/load-audio'
import { defaultNativeSound, NATIVE_SOUND_IDS } from '../shared/native-sounds'
import type { NativeSoundConfig, NativeSoundId, NativeSoundUpdate } from '../shared/native-sounds'
import type { Asset } from '../shared/types/investigation.types'
import { NEW_ASSET } from '../shared/testing/new-asset'

const DRONE = 'mythos.level2_drone'
const asset = (id: number): Asset => ({
  ...NEW_ASSET,
  id, type: 'ambience', title: `File ${id}`, file_path: `${id}.wav`, spotify_uri: null, volume: 1, start_ms: 0, end_ms: null,
  bpm: null, key: null, tags: [], missing_flag: 1, file_size: null, credit: null
})

let saved: NativeSoundConfig[]
let api: Record<string, ReturnType<typeof vi.fn>>
let store: typeof import('./native-sounds.store').useNativeSoundsStore
let audioStore: typeof import('./audio.store').useAudioStore
let native: typeof import('../audio/NativeSounds').NativeSounds

beforeEach(async () => {
  await loadAudio()
  saved = NATIVE_SOUND_IDS.map(defaultNativeSound)
  api = {
    getNativeSounds: vi.fn(async () => saved),
    getNativeRecordings: vi.fn(async () => ({ slots: [], chases: [], stingers: [] })),
    updateNativeSound: vi.fn(async (id: NativeSoundId, { dsp_params, ...change }: NativeSoundUpdate) => {
      saved = saved.map((config) => (config.slot_id === id ? { ...config, ...change, dsp_params: { ...config.dsp_params, ...dsp_params } } : config))
      return saved.find(({ slot_id }) => slot_id === id)
    }),
    resetNativeSounds: vi.fn(async () => (saved = NATIVE_SOUND_IDS.map(defaultNativeSound))),
    importPack: vi.fn(async () => null),
    getPsychologicalConfig: vi.fn(async () => ({ bouts: [], stingers: [{ id: 1, pool_id: 'violence', asset_id: 2, enabled: true, volume: 1 }] })),
    getVoicePresets: vi.fn(async () => []),
    getAllAssets: vi.fn(async () => [asset(1)]),
    checkAssetFiles: vi.fn(async () => [asset(1)]),
    onCoverFound: vi.fn()
  }
  vi.stubGlobal('window', { api })
  store = (await import('./native-sounds.store')).useNativeSoundsStore
  audioStore = (await import('./audio.store')).useAudioStore
  native = (await import('../audio/NativeSounds')).NativeSounds
  vi.spyOn(console, 'error').mockImplementation(() => {})
})
afterEach(() => {
  vi.restoreAllMocks()
  unloadAudio()
})

const drone = () => store.getState().configs.find(({ slot_id }) => slot_id === DRONE)!

it('comes with the library, and reaches the sound', async () => {
  saved = saved.map((config) => (config.slot_id === DRONE ? { ...config, volume: 0.4 } : config))
  await audioStore.getState().loadAssets()
  await settle()
  expect(store.getState().status).toBe('ready')
  expect(native.config(DRONE).volume).toBe(0.4)
})

it('changes at once, and keeps the newest value whatever the order of the answers', async () => {
  await audioStore.getState().loadAssets()
  await settle()
  const answers: (() => void)[] = []
  api.updateNativeSound.mockImplementation((_id: NativeSoundId, change: NativeSoundUpdate) =>
    new Promise((resolve) => answers.push(() => resolve({ ...defaultNativeSound(DRONE), ...change }))))
  const first = store.getState().update(DRONE, { volume: 0.2 })
  const second = store.getState().update(DRONE, { volume: 0.7 })
  expect(native.config(DRONE).volume).toBe(0.7)
  answers.reverse().forEach((answer) => answer())
  await Promise.all([first, second])
  expect(drone().volume).toBe(0.7)
})

it('goes back to what is saved when a change is refused', async () => {
  await audioStore.getState().loadAssets()
  await settle()
  api.updateNativeSound.mockRejectedValue(new Error('disk full'))
  await expect(store.getState().update(DRONE, { volume: 0.2 })).rejects.toThrow('disk full')
  expect(drone().volume).toBe(1)
  expect(native.config(DRONE).volume).toBe(1)
})

it('gives the slot back to the synthesizer when its file is removed from the library', async () => {
  await audioStore.getState().loadAssets()
  await settle()
  await store.getState().update(DRONE, { mode: 'custom', custom_asset_id: 1 })
  expect(native.getProblems().get(DRONE)).toBe('missing')
  audioStore.getState().removeAsset(1)
  expect(drone()).toMatchObject({ mode: 'synthetic', custom_asset_id: null })
  expect(native.getProblems().size).toBe(0)
})

it('resets the slots of one screen and leaves the others, even with a change on its way', async () => {
  await audioStore.getState().loadAssets()
  await settle()
  const HEART = 'mythos.level3_heartbeat'
  await store.getState().update('madness.phobia_sting', { volume: 0.3 })
  let answer = () => {}
  api.updateNativeSound.mockImplementation(() => new Promise((resolve) => { answer = () => resolve({ ...defaultNativeSound(HEART), volume: 0.2 }) }))
  const late = store.getState().update(HEART, { volume: 0.2 })
  await store.getState().reset([DRONE, HEART])
  answer()
  await late
  expect(api.resetNativeSounds).toHaveBeenCalledWith([DRONE, HEART])
  const volumeOf = (id: NativeSoundId) => store.getState().configs.find(({ slot_id }) => slot_id === id)!.volume
  expect([volumeOf(HEART), volumeOf('madness.phobia_sting')]).toEqual([1, 0.3])
})

it('brings a pack to the library and to the slots, with a file of two slots only once', async () => {
  await audioStore.getState().loadAssets()
  await settle()
  const credit = { pack_name: 'Noite', license: 'CC0', source_url: 'https://a.b', author: 'Ana' }
  api.importPack.mockImplementation(async () => {
    saved = saved.map((config, i) => (i === 1 || i === 2 ? { ...config, mode: 'custom', custom_asset_id: 2 } : config))
    const added: Asset = { ...asset(2), credit, is_native_only: 1 }
    return {
      pack_name: 'Noite', refused: [], synthetic: [], assets: [added, added, { ...asset(1), credit }],
      mapped: [
        { slot_id: DRONE, asset: added, isNew: true }, { slot_id: 'mythos.level3_heartbeat', asset: added, isNew: false },
        { slot_id: 'mythos.level1_bed', asset: { ...asset(1), credit }, isNew: false }
      ]
    }
  })
  const { usePsychologicalStore } = await import('./psychological.store')
  api.getVoicePresets.mockClear()
  await store.getState().importPack()
  expect(usePsychologicalStore.getState().stingers).toHaveLength(1)
  expect(api.getVoicePresets).toHaveBeenCalledTimes(1)
  expect(audioStore.getState().assets.map(({ id, credit, is_native_only }) => [id, credit?.author, is_native_only])).toEqual([[1, 'Ana', 0], [2, 'Ana', 1]])
  expect(drone()).toMatchObject({ mode: 'custom', custom_asset_id: 2 })
})
