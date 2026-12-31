import { beforeEach, expect, it, vi } from 'vitest'
import type { Stinger, StingerPoolId } from '../../shared/psychological'
import { MAX_STINGERS_PER_POOL } from '../../shared/psychological'

const { importFile, ImportError } = vi.hoisted(() => ({ importFile: vi.fn(), ImportError: class extends Error {} }))
vi.mock('../native-sounds/import-file', () => ({ importFile, ImportError }))
vi.mock('../../audio/StingerPools', () => ({ StingerPools: { configure: vi.fn() } }))
const { usePsychologicalStore } = await import('../../state/psychological.store')
const { useStingerImportStore } = await import('./stinger-import.store')

const files = (...names: string[]) => names.map((name) => ({ name }) as File)
const stinger = (id: number, pool_id: StingerPoolId = 'phobia'): Stinger => ({ id, pool_id, asset_id: id, enabled: true, volume: 1, moment: 'any' })
const addStinger = vi.fn(async (pool_id: StingerPoolId, id: number) => stinger(id, pool_id))
const store = () => useStingerImportStore.getState()

beforeEach(() => {
  vi.stubGlobal('window', { api: { addStinger } })
  vi.spyOn(console, 'error').mockImplementation(() => {})
  importFile.mockReset().mockImplementation(async (_type: string, { name }: File) => name.length)
  addStinger.mockClear()
  usePsychologicalStore.setState({ stingers: [] })
  useStingerImportStore.setState({ progress: null, report: null })
})

it('adds many files at once, and tells what repeated and what did not enter', async () => {
  usePsychologicalStore.setState({ stingers: [stinger(1)] })
  importFile.mockImplementationOnce(async () => { throw new ImportError('“longo.wav” passa de 10 minutos.') })
  addStinger.mockImplementationOnce(async () => { throw new Error('disk') })
  await store().addFiles('phobia', files('longo.wav', 'disco.wav', 'a', 'bb'))
  expect(importFile).toHaveBeenLastCalledWith('sfx', { name: 'bb' })
  expect(store()).toMatchObject({
    progress: null,
    report: { place: 'phobia', added: 1, repeated: 1, problems: ['“longo.wav” passa de 10 minutos.', expect.stringContaining('disco.wav')] }
  })
  expect(usePsychologicalStore.getState().stingers.map(({ id }) => id)).toEqual([1, 2])
})

it('does not import what would not fit in the pool', async () => {
  usePsychologicalStore.setState({ stingers: Array.from({ length: MAX_STINGERS_PER_POOL - 1 }, (_, i) => stinger(100 + i)) })
  await store().addFiles('phobia', files('a', 'bb', 'ccc'))
  expect(importFile).toHaveBeenCalledTimes(1)
  expect(store().report).toMatchObject({ added: 1, problems: [expect.stringContaining('50')] })
})

it('takes one batch at a time', async () => {
  const first = store().addFiles('phobia', files('a', 'bb'))
  expect(store().progress).toEqual({ place: 'phobia', current: 1, total: 2 })
  await store().addFiles('mania', files('ccc'))
  await first
  expect(importFile).toHaveBeenCalledTimes(2)
})

it('brings a music for a bout, which goes to its own list', async () => {
  const addBoutTrack = vi.fn(async (kind: string, id: number) => ({ id, kind, asset_id: id, enabled: true, volume: 1 }))
  vi.stubGlobal('window', { api: { addStinger, addBoutTrack } })
  usePsychologicalStore.setState({ stingers: [stinger(1)], music: [] })
  await store().addFiles('music:phobia', files('a', 'a', 'bb'))
  expect(importFile).toHaveBeenLastCalledWith('music', { name: 'bb' })
  expect(store().report).toMatchObject({ place: 'music:phobia', added: 2, repeated: 1, problems: [] })
  expect(usePsychologicalStore.getState().music.map(({ id }) => id)).toEqual([1, 2])
  expect(addStinger).not.toHaveBeenCalled()
})
