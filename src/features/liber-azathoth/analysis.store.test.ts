import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { AssetAnalysis } from '../../audio/analysis/analyzeAsset'
import type { Asset } from '../../shared/types/investigation.types'
import { NEW_ASSET } from '../../shared/testing/new-asset'

const { analyzeAsset, updateAsset } = vi.hoisted(() => ({ analyzeAsset: vi.fn(), updateAsset: vi.fn() }))
vi.mock('../../audio/analysis/analyzeAsset', () => ({ analyzeAsset }))
vi.mock('../../audio/effect-limit', () => ({ EffectTooLongError: class extends Error {} }))
vi.stubGlobal('window', { api: { updateAsset } })

const { EffectTooLongError } = await import('../../audio/effect-limit')
const { useAudioStore } = await import('../../state/audio.store')
const { useAnalysisStore } = await import('./analysis.store')

const make = (id: number): Asset => ({
  ...NEW_ASSET,
  id, title: `Som ${id}`, type: 'music', file_path: null, spotify_uri: null, volume: 1,
  start_ms: 0, end_ms: null, bpm: null, key: null, tags: [], missing_flag: 0, file_size: null, credit: null
})
const RESULT: AssetAnalysis = { tempo: { bpm: 90, confidence: 0.8 }, key: null, first_sound_ms: 700 }
const { enqueue, cancel } = useAnalysisStore.getState()
const status = (id: number) => useAnalysisStore.getState().states[id]?.status
const asset = (id: number) => useAudioStore.getState().assets.find((other) => other.id === id)

/** Each analysis waits here until the test ends it. */
let running: { id: number; signal: AbortSignal; finish: (result: AssetAnalysis) => void; fail: (cause: Error) => void }[]

beforeEach(() => {
  running = []
  updateAsset.mockReset().mockResolvedValue(undefined)
  analyzeAsset.mockReset().mockImplementation(({ id }: Asset, signal: AbortSignal) =>
    new Promise((finish, fail) => {
      signal.addEventListener('abort', () => fail(signal.reason))
      running.push({ id, signal, finish, fail })
    }))
  useAudioStore.setState({ assets: [1, 2, 3].map(make) })
  useAnalysisStore.setState({ states: {} })
})

describe('analysis queue', () => {
  it('analyses one asset at a time, once each, and saves what it finds', async () => {
    enqueue(1)
    enqueue(2)
    enqueue(1)
    expect([status(1), status(2)]).toEqual(['analyzing', 'queued'])
    expect(running).toHaveLength(1)

    running[0].finish(RESULT)
    await vi.waitFor(() => expect(status(2)).toBe('analyzing'))
    expect(status(1)).toBe('done')
    expect(updateAsset).toHaveBeenCalledExactlyOnceWith(1, { bpm: 90, key: null, first_sound_ms: 700 })
    expect(asset(1)).toMatchObject({ bpm: 90, key: null, first_sound_ms: 700 })

    running[1].finish(RESULT)
    await vi.waitFor(() => expect(status(2)).toBe('done'))
    expect(running).toHaveLength(2)
  })

  it('goes on after a failure and tells a long file apart', async () => {
    const logged = vi.spyOn(console, 'error').mockImplementation(() => {})
    enqueue(1)
    enqueue(2)
    running[0].fail(new EffectTooLongError())
    await vi.waitFor(() => expect(running).toHaveLength(2))
    running[1].fail(new Error('unreadable'))
    await vi.waitFor(() => expect(status(2)).toBe('failed'))
    expect(status(1)).toBe('too-long')
    expect(updateAsset).not.toHaveBeenCalled()

    enqueue(2)
    running[2].finish(RESULT)
    await vi.waitFor(() => expect(status(2)).toBe('done'))
    logged.mockRestore()
  })

  it('never writes over a cancelled asset', async () => {
    enqueue(1)
    enqueue(2)
    enqueue(3)
    cancel(1)
    cancel(2)
    expect(running[0].signal.aborted).toBe(true)
    await vi.waitFor(() => expect(status(3)).toBe('analyzing'))
    expect(running.map(({ id }) => id)).toEqual([1, 3])
    expect([status(1), status(2)]).toEqual([undefined, undefined])
    running[1].finish(RESULT)
    await vi.waitFor(() => expect(status(3)).toBe('done'))
    expect(updateAsset).toHaveBeenCalledExactlyOnceWith(3, { bpm: 90, key: null, first_sound_ms: 700 })
  })
})
