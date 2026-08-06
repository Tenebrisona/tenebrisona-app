import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { assertEffectLength, EffectTooLongError } from '../../audio/effect-limit'
import type { Asset, AssetType } from '../../shared/types/investigation.types'
import { useAudioStore } from '../../state/audio.store'
import { useAnalysisStore } from './analysis.store'
import { useImportStore } from './import.store'

vi.mock('../../audio/effect-limit', () => ({ assertEffectLength: vi.fn(), EffectTooLongError: class extends Error {} }))
vi.mock('../../audio/analysis/analyzeAsset', () => ({ analyzeAsset: vi.fn() }))

const files = (...names: string[]) => names.map((name) => ({ name }) as File)
const importAsset = vi.fn(async ({ title, type }: { title: string; type: AssetType }) => ({
  asset: { id: title.length, title, type } as Asset,
  isNew: title !== 'Velho'
}))
const enqueue = vi.fn()
const report = () => useImportStore.getState().report

beforeEach(() => {
  vi.stubGlobal('window', { api: { importAsset, getPathForFile: (file: File) => `C:/${file.name}` } })
  vi.stubGlobal('URL', { createObjectURL: () => 'blob:x', revokeObjectURL: () => {} })
  vi.spyOn(console, 'error').mockImplementation(() => {})
  vi.mocked(assertEffectLength).mockReset().mockResolvedValue()
  importAsset.mockClear()
  enqueue.mockClear()
  useImportStore.setState(useImportStore.getInitialState(), true)
  useAudioStore.setState(useAudioStore.getInitialState(), true)
  useAnalysisStore.setState({ enqueue })
})
afterEach(() => {
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
})

it('tells apart what is new, repeated, of another format and broken', async () => {
  importAsset.mockImplementationOnce(async () => { throw new Error('disk') })
  await useImportStore.getState().importFiles(files('Ruim.mp3', 'Novo.MP3', 'Velho.wav', 'mapa.jpg', 'sem-ponto'), 'music')
  expect(report()).toMatchObject({
    added: [{ title: 'Novo' }], repeated: [{ title: 'Velho' }], tooLong: [], unsupported: ['mapa.jpg', 'sem-ponto'], failed: ['Ruim.mp3']
  })
  expect(useAudioStore.getState().assets.map(({ title }) => title)).toEqual(['Novo'])
  expect(enqueue).toHaveBeenCalledTimes(1)

  useImportStore.getState().dismiss('failed')
  expect(report().failed).toEqual([])
  expect(report().added).toHaveLength(1)
})

it('checks the length of effects only, before importing them', async () => {
  vi.mocked(assertEffectLength).mockRejectedValueOnce(new EffectTooLongError())
  await useImportStore.getState().importFiles(files('Longo.mp3', 'Curto.mp3'), 'sfx')
  expect(report()).toMatchObject({ tooLong: ['Longo.mp3'], added: [{ title: 'Curto' }] })
  expect(enqueue).not.toHaveBeenCalled()

  vi.mocked(assertEffectLength).mockClear()
  await useImportStore.getState().importFiles(files('Longo.mp3'), 'ambience')
  expect(assertEffectLength).not.toHaveBeenCalled()
})

it('drops the mark of a missing sound that is imported again from where it was', async () => {
  useAudioStore.setState({ assets: [{ id: 5, title: 'Velho', volume: 0.3, missing_flag: 1 } as Asset] })
  importAsset.mockImplementationOnce(async () => ({ asset: { id: 5, title: 'Velho', missing_flag: 0 } as Asset, isNew: false }))
  await useImportStore.getState().importFiles(files('Velho.wav'), 'music')
  expect(useAudioStore.getState().assets).toMatchObject([{ id: 5, volume: 0.3, missing_flag: 0 }])
})

it('brings to the library, once, a file that was only for the sounds of the app', async () => {
  const updateAsset = vi.fn(async () => {})
  Object.assign(window.api, { updateAsset })
  useAudioStore.setState({ assets: [{ id: 5, title: 'Velho', type: 'sfx', volume: 0.3, is_native_only: 1 } as Asset] })
  importAsset.mockImplementationOnce(async () => ({
    asset: { id: 5, title: 'Velho', type: 'sfx', is_native_only: 0, bpm: null, key: null } as Asset, isNew: false
  }))
  await useImportStore.getState().importFiles(files('Velho.wav'), 'music')
  expect(importAsset.mock.lastCall![0]).not.toHaveProperty('native_only')
  expect(report()).toMatchObject({ added: [{ id: 5, type: 'music' }], repeated: [] })
  expect(useAudioStore.getState().assets).toEqual([expect.objectContaining({ id: 5, type: 'music', volume: 0.3, is_native_only: 0 })])
  expect(updateAsset).toHaveBeenCalledWith(5, { type: 'music' })
  expect(enqueue).toHaveBeenCalledWith(5)
})

it('shows the progress and does not start another batch over the first one', async () => {
  const first = useImportStore.getState().importFiles(files('a.mp3', 'bb.mp3'), 'music')
  expect(useImportStore.getState().progress).toEqual({ current: 1, total: 2 })
  await useImportStore.getState().importFiles(files('ccc.mp3'), 'music')
  await first
  expect(useImportStore.getState().progress).toBeNull()
  expect(report().added.map(({ title }) => title)).toEqual(['a', 'bb'])
})
