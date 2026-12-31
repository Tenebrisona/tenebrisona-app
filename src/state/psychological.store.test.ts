import { beforeEach, expect, it, vi } from 'vitest'
import { defaultBoutEffect } from '../shared/psychological'
import type { BoutTrack, Stinger } from '../shared/psychological'
import { NEW_ASSET } from '../shared/testing/new-asset'
import { BOUT_KINDS } from '../shared/types/sanity.types'
import type { Asset } from '../shared/types/investigation.types'

const { configure } = vi.hoisted(() => ({ configure: vi.fn() }))
vi.mock('../audio/StingerPools', () => ({ StingerPools: { configure } }))
const { useAudioStore } = await import('./audio.store')
const { usePsychologicalStore } = await import('./psychological.store')

const DEFAULTS = { bouts: BOUT_KINDS.map(defaultBoutEffect), stingers: [] as Stinger[], music: [] as BoutTrack[] }
const asset = (id: number): Asset => ({ ...NEW_ASSET, id, title: 'Grito', type: 'sfx', file_path: '/a.mp3' })
const stinger = (id: number, change: Partial<Stinger> = {}): Stinger => ({ id, pool_id: 'phobia', asset_id: id, enabled: true, volume: 1, moment: 'any', ...change })
const api = {
  getPsychologicalConfig: vi.fn(), updateBoutEffect: vi.fn(), updateStinger: vi.fn(), addStinger: vi.fn(), removeStinger: vi.fn(), resetPsychological: vi.fn(),
  addBoutTrack: vi.fn(), updateBoutTrack: vi.fn(), removeBoutTrack: vi.fn()
}
vi.stubGlobal('window', { api })
const store = () => usePsychologicalStore.getState()
const phobia = () => store().bouts.find(({ kind }) => kind === 'phobia')!

beforeEach(() => {
  vi.resetAllMocks()
  vi.spyOn(console, 'error').mockImplementation(() => {})
  api.getPsychologicalConfig.mockResolvedValue(DEFAULTS)
  useAudioStore.setState({ assets: [asset(1), asset(2)], assetsStatus: 'ready' })
  usePsychologicalStore.setState({ ...DEFAULTS, status: 'ready' })
})

it('applies a change at once, and during a drag keeps only the last answer', async () => {
  const answers: ((value: unknown) => void)[] = []
  api.updateBoutEffect.mockImplementation(() => new Promise((resolve) => answers.push(resolve)))
  const saves = [store().updateBout('phobia', { level: 0.3 }), store().updateBout('phobia', { level: 0.6 })]
  expect(phobia().level).toBe(0.6)
  expect(configure.mock.lastCall![0]).toMatchObject({ bouts: expect.arrayContaining([expect.objectContaining({ kind: 'phobia', level: 0.6 })]) })
  answers[0]({ ...phobia(), level: 0.3 })
  await saves[0]
  expect(phobia().level).toBe(0.6)
  answers[1]({ ...phobia(), level: 0.6 })
  await saves[1]
  expect(phobia().level).toBe(0.6)
})

it('goes back to what is saved when a change cannot be saved', async () => {
  api.updateBoutEffect.mockRejectedValue(new Error('disk full'))
  await expect(store().updateBout('phobia', { level: 0 })).rejects.toThrow('disk full')
  expect(phobia()).toEqual(defaultBoutEffect('phobia'))
})

it('adds a file once, and lets it go with the library', async () => {
  api.addStinger.mockResolvedValue(stinger(1))
  await store().addStinger('phobia', 1)
  await store().addStinger('phobia', 1)
  expect(store().stingers).toEqual([stinger(1)])
  useAudioStore.getState().removeAsset(1)
  expect(store().stingers).toEqual([])
})

it('does not bring back a file that was removed while it was being saved', async () => {
  usePsychologicalStore.setState({ stingers: [stinger(1), stinger(2, { pool_id: 'mania' })] })
  let answer: (saved: Stinger) => void = () => {}
  api.updateStinger.mockImplementation(() => new Promise((resolve) => { answer = resolve }))
  const saving = store().updateStinger(1, { volume: 0.5 })
  api.resetPsychological.mockResolvedValue({ ...DEFAULTS, stingers: [stinger(2, { pool_id: 'mania' })] })
  await store().reset('phobia')
  answer(stinger(1, { volume: 0.5 }))
  await saving
  expect(store().stingers).toEqual([stinger(2, { pool_id: 'mania' })])
})

it('keeps the musics of a bout apart from its stings', async () => {
  const track = (id: number, change: Partial<BoutTrack> = {}): BoutTrack => ({ id, kind: 'phobia', asset_id: id, enabled: true, volume: 1, ...change })
  api.addBoutTrack.mockImplementation(async (kind: BoutTrack['kind'], id: number) => track(id, { kind }))
  usePsychologicalStore.setState({ stingers: [stinger(1)] })
  await store().addTrack('phobia', 1)
  await store().addTrack('phobia', 1)
  await store().addTrack('mania', 2)
  expect(store().music).toEqual([track(1), track(2, { kind: 'mania' })])

  // The sting and the track have the same id, and each one waits for its own answer
  api.updateStinger.mockResolvedValue(stinger(1, { volume: 0.2 }))
  api.updateBoutTrack.mockResolvedValue(track(1, { volume: 0.4 }))
  await Promise.all([store().updateTrack(1, { volume: 0.4 }), store().updateStinger(1, { volume: 0.2 })])
  expect([store().music[0].volume, store().stingers[0].volume]).toEqual([0.4, 0.2])

  api.resetPsychological.mockResolvedValue(DEFAULTS)
  await store().reset('phobia')
  expect(store().music).toEqual([track(2, { kind: 'mania' })])
  useAudioStore.getState().removeAsset(2)
  expect(store().music).toEqual([])
})
