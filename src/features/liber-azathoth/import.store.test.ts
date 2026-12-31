import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { readSeconds } from '../../audio/effect-limit'
import type { Asset } from '../../shared/types/investigation.types'
import type { AssetImport } from '../../shared/types/ipc'
import { useAudioStore } from '../../state/audio.store'
import { useAnalysisStore } from './analysis.store'
import { useImportStore } from './import.store'

vi.mock('../../audio/effect-limit', () => ({ readSeconds: vi.fn(), EffectTooLongError: class extends Error {} }))
vi.mock('../../audio/AssetSource', () => ({ MAX_DECODED_SECONDS: 600 }))
vi.mock('../../audio/analysis/analyzeAsset', () => ({ analyzeAsset: vi.fn() }))

const files = (...names: string[]) => names.map((name) => ({ name }) as File)
const importAsset = vi.fn(async ({ title, type }: AssetImport) => ({
  asset: { id: title.length, title, type: type === 'auto' ? 'ambience' : type, bpm: null, key: null } as Asset,
  isNew: title !== 'Velho'
}))
const enqueue = vi.fn()
const report = () => useImportStore.getState().report

beforeEach(() => {
  vi.stubGlobal('window', { api: { importAsset, getPathForFile: (file: File) => `C:/${file.name}` } })
  vi.stubGlobal('URL', { createObjectURL: () => 'blob:x', revokeObjectURL: () => {} })
  vi.spyOn(console, 'error').mockImplementation(() => {})
  vi.mocked(readSeconds).mockReset().mockResolvedValue(3)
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
  vi.mocked(readSeconds).mockResolvedValueOnce(600.5)
  await useImportStore.getState().importFiles(files('Longo.mp3', 'Curto.mp3'), 'sfx')
  expect(report()).toMatchObject({ tooLong: ['Longo.mp3'], added: [{ title: 'Curto' }] })
  expect(enqueue).not.toHaveBeenCalled()

  // One that does not tell its duration may still be music
  vi.mocked(readSeconds).mockRejectedValue(new Error('no duration'))
  await useImportStore.getState().importFiles(files('Mudo.mp3'), 'sfx')
  expect(report().failed).toEqual(['Mudo.mp3'])
  await useImportStore.getState().importFiles(files('Mudo.mp3'), 'ambience')
  expect(importAsset).toHaveBeenLastCalledWith(expect.objectContaining({ title: 'Mudo', duration_ms: null }))
})

it('uses the type that the app chose, and does not guess the tempo that the file already tells', async () => {
  const chosen: Partial<Asset>[] = [{ id: 1, type: 'sfx', bpm: null, key: null }, { id: 2, type: 'music', bpm: 90, key: null }, { id: 3, type: 'music', bpm: null, key: null }]
  for (const asset of chosen) importAsset.mockResolvedValueOnce({ asset: asset as Asset, isNew: true })
  await useImportStore.getState().importFiles(files('a.mp3', 'b.mp3', 'c.mp3'), 'auto')
  expect(importAsset.mock.calls[0][0]).toMatchObject({ type: 'auto', duration_ms: 3000 })
  expect(report().added.map(({ type }) => type)).toEqual(['sfx', 'music', 'music'])
  expect(enqueue.mock.calls).toEqual([[3]])
})

describe('a link', () => {
  const downloadAudio = vi.fn()
  beforeEach(() => {
    Object.assign(window.api, { downloadAudio: downloadAudio.mockReset() })
  })
  const link = (type: 'sfx' | 'auto' = 'auto') => useImportStore.getState().importLink('https://example.org/a', type)

  it('is downloaded, and then imported from where it is', async () => {
    downloadAudio.mockResolvedValue({ status: 'downloaded', filePath: 'C:\\data\\Chuva [x].mp3', title: 'Chuva', duration_ms: 4000 })
    const done = link()
    expect(useImportStore.getState().link).toBe('downloading')
    expect(await link()).toBe(false)
    expect(await done).toBe(true)
    expect(downloadAudio).toHaveBeenCalledTimes(1)
    expect(importAsset).toHaveBeenCalledWith({ title: 'Chuva', type: 'auto', duration_ms: 4000, file_path: 'C:\\data\\Chuva [x].mp3' })
    expect([useImportStore.getState().link, report().added.length]).toEqual(['idle', 1])
  })

  it('waits for the import that is going on', async () => {
    let answer!: (value: unknown) => void
    downloadAudio.mockReturnValue(new Promise((resolve) => { answer = resolve }))
    const done = link()
    const other = useImportStore.getState().importFiles(files('a.mp3', 'bb.mp3'), 'music')
    answer({ status: 'downloaded', filePath: '/x/ccc.mp3', title: 'ccc', duration_ms: null })
    await Promise.all([done, other])
    expect(importAsset.mock.calls.map(([{ title }]) => title)).toEqual(['a', 'bb', 'ccc'])
  })

  it('goes back to the start, without a warning, when the Keeper cancels', async () => {
    downloadAudio.mockResolvedValueOnce({ status: 'canceled' })
    expect(await link()).toBe(false)
    expect(useImportStore.getState().link).toBe('idle')
    downloadAudio.mockResolvedValueOnce({ status: 'timed_out' })
    await link()
    expect(useImportStore.getState().link).toBe('timed_out')
  })

  it('tells why there is nothing to import', async () => {
    downloadAudio.mockResolvedValueOnce({ status: 'missing_tool' })
    expect(await link()).toBe(false)
    expect(useImportStore.getState().link).toBe('missing_tool')
    downloadAudio.mockRejectedValueOnce(new Error('uri'))
    await link()
    expect(useImportStore.getState().link).toBe('failed')
    downloadAudio.mockResolvedValueOnce({ status: 'downloaded', filePath: '/x/long.mp3', title: 'long', duration_ms: 700_000 })
    await link('sfx')
    expect(report().tooLong).toEqual(['long.mp3'])
    expect(importAsset).not.toHaveBeenCalled()
  })
})

it('drops the mark of a missing sound that is imported again from where it was', async () => {
  useAudioStore.setState({ assets: [{ id: 5, title: 'Velho', volume: 0.3, missing_flag: 1 } as Asset] })
  importAsset.mockImplementationOnce(async () => ({ asset: { id: 5, title: 'Velho', missing_flag: 0 } as Asset, isNew: false }))
  await useImportStore.getState().importFiles(files('Velho.wav'), 'music')
  expect(useAudioStore.getState().assets).toMatchObject([{ id: 5, volume: 0.3, missing_flag: 0 }])
})

it('brings to the library, once, a file that was only for the sounds of the app', async () => {
  useAudioStore.setState({ assets: [{ id: 5, title: 'Velho', type: 'sfx', volume: 0.3, is_native_only: 1 } as Asset] })
  importAsset.mockImplementationOnce(async () => ({
    asset: { id: 5, title: 'Velho', type: 'music', is_native_only: 0, bpm: null, key: null } as Asset, isNew: false
  }))
  await useImportStore.getState().importFiles(files('Velho.wav'), 'music')
  expect(importAsset.mock.lastCall![0]).not.toHaveProperty('native_only')
  expect(report()).toMatchObject({ added: [{ id: 5, type: 'music' }], repeated: [] })
  expect(useAudioStore.getState().assets).toEqual([expect.objectContaining({ id: 5, type: 'music', volume: 0.3, is_native_only: 0 })])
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
