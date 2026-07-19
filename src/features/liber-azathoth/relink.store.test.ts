import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { setLocale } from '../../shared/i18n'
import { AssetPlayer } from '../../audio/AssetPlayer'
import type { RelinkFolderResult, RelinkResult } from '../../shared/types/ipc'
import type { Asset } from '../../shared/types/investigation.types'
import { useAudioStore } from '../../state/audio.store'
import { useRelinkStore } from './relink.store'

vi.mock('../../audio/AssetPlayer', () => ({ AssetPlayer: { applyTrim: vi.fn() } }))

const lost = { id: 1, title: 'Chuva', volume: 0.4, file_path: 'C:/a/Chuva.wav', file_size: 10, missing_flag: 1 } as Asset
/** As the database has it: the volume on its way there is not in the answer. */
const back = { ...lost, volume: 1, file_path: 'C:/b/Chuva.wav', missing_flag: 0 } as Asset
const api = {
  relinkAsset: vi.fn<() => Promise<RelinkResult>>(),
  relinkAssetFolder: vi.fn<() => Promise<RelinkFolderResult | null>>(),
  checkAssetFiles: vi.fn<() => Promise<Asset[]>>()
}
const relink = () => useRelinkStore.getState()
const library = () => useAudioStore.getState().assets

beforeEach(() => {
  vi.stubGlobal('window', { api })
  vi.spyOn(console, 'error').mockImplementation(() => {})
  api.relinkAsset.mockReset().mockResolvedValue({ status: 'relinked', asset: back })
  api.relinkAssetFolder.mockReset().mockResolvedValue({ relinked: [back], unresolved: [] })
  api.checkAssetFiles.mockReset().mockResolvedValue([back])
  vi.mocked(AssetPlayer.applyTrim).mockClear()
  useRelinkStore.setState(useRelinkStore.getInitialState(), true)
  useAudioStore.setState({ assets: [lost] })
})
afterEach(() => {
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
})

it('points a sound to its new file and keeps what the Keeper had set', async () => {
  await relink().relinkOne(1)
  expect(library()).toEqual([{ ...lost, file_path: back.file_path, missing_flag: 0 }])
  expect(AssetPlayer.applyTrim).toHaveBeenCalledWith(library()[0])
  expect(relink()).toMatchObject({ busy: null, error: null })
})

it('says why a file was refused, and nothing when the Keeper gives up', async () => {
  api.relinkAsset.mockResolvedValueOnce({ status: 'refused', message: 'Não é áudio.' })
  await relink().relinkOne(1)
  expect(relink().error).toBe('Não é áudio.')

  api.relinkAsset.mockResolvedValueOnce({ status: 'canceled' })
  await relink().relinkOne(1)
  expect(relink().error).toBeNull()
  expect(library()).toEqual([lost])
})

it('keeps the summary of a folder, and runs one search at a time', async () => {
  const searching = relink().relinkFolder()
  expect(relink().busy).toBe('folder')
  await relink().relinkOne(1)
  await relink().relinkFolder()
  await searching
  expect(api.relinkAsset).not.toHaveBeenCalled()
  expect(api.relinkAssetFolder).toHaveBeenCalledTimes(1)
  expect(relink()).toMatchObject({ busy: null, summary: { unresolved: [] } })
  expect(library()[0].missing_flag).toBe(0)

  relink().closeSummary()
  api.relinkAssetFolder.mockResolvedValueOnce(null)
  await relink().relinkFolder()
  expect(relink().summary).toBeNull()
})

it('tells a folder that is too big from any other failure', async () => {
  api.relinkAssetFolder.mockRejectedValueOnce(new Error('A pasta tem arquivos demais. Escolha uma pasta menor.'))
  await relink().relinkFolder()
  expect(relink().error).toBe('A pasta tem arquivos demais. Escolha uma pasta menor.')

  api.relinkAssetFolder.mockRejectedValueOnce(new Error('EPERM'))
  await relink().relinkFolder()
  expect(relink()).toMatchObject({ error: 'Não foi possível procurar nesta pasta. Tente de novo.', busy: null })
})

it('drops a notice in the old language', async () => {
  api.relinkAsset.mockResolvedValueOnce({ status: 'refused', message: 'Não é áudio.' })
  await relink().relinkOne(1)
  setLocale('en-US')
  expect(relink().error).toBeNull()
  setLocale('pt-BR')
})
