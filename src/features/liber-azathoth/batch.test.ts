import { describe, expect, it, vi } from 'vitest'
import type { Asset } from '../../shared/types/investigation.types'
import { NEW_ASSET } from '../../shared/testing/new-asset'
import { countOverTagLimit, levelAssets, rangeOf, splitByEffectLength, splitTags } from './batch'
import type { Meter } from './batch'

const sound = (id: number, change: Partial<Asset> = {}): Asset => ({ ...NEW_ASSET, id, title: `${id}`, type: 'music', file_path: null, ...change })
const run = (signal = new AbortController().signal) => ({ signal, onProgress: () => {} })
const ids = (assets: Asset[]) => assets.map(({ id }) => id)

describe('splitByEffectLength', () => {
  it('leaves out what is too long or cannot be read, without reading what is an effect already', async () => {
    const check = vi.fn(async (url: string) => {
      if (url.endsWith('2')) throw new Error('too long')
    })
    const { fit, out } = await splitByEffectLength([sound(1), sound(2), sound(3, { type: 'sfx' })], check, run())
    expect(ids(fit)).toEqual([3, 1])
    expect(ids(out)).toEqual([2])
    expect(check).toHaveBeenCalledTimes(2)
  })
})

describe('levelAssets', () => {
  const meter = (sounds: Asset[]): Meter => ({
    current: (id) => sounds.find((asset) => asset.id === id),
    measure: vi.fn(async ({ id }) => {
      if (id === 3) throw new Error('unreadable')
      return { duration_ms: 1000, measured_lufs: -20, peak_db: -3 }
    }),
    volumeFor: ({ measured_lufs }) => (measured_lufs === -100 ? null : 0.5),
    saveMeasures: vi.fn(async () => {}),
    saveVolume: vi.fn(async () => {})
  })

  it('measures only what was not measured, and goes on after a failure', async () => {
    const sounds = [sound(1), sound(2, { measured_lufs: -10, peak_db: 0 }), sound(3), sound(4, { measured_lufs: -100, peak_db: -100 })]
    const tools = meter(sounds)
    const { leveled, failed } = await levelAssets(sounds, tools, run())
    expect(leveled).toBe(2)
    expect(ids(failed)).toEqual([3, 4])
    expect(tools.measure).toHaveBeenCalledTimes(2)
    expect(tools.saveMeasures).toHaveBeenCalledTimes(1)
  })

  it('stops where it is canceled', async () => {
    const sounds = [sound(1), sound(2)]
    const tools = meter(sounds)
    const stop = new AbortController()
    vi.mocked(tools.saveVolume).mockImplementation(async () => stop.abort())
    expect((await levelAssets(sounds, tools, run(stop.signal))).leveled).toBe(1)
    expect(tools.measure).toHaveBeenCalledTimes(1)
  })

  it('measures again a sound that was cut meanwhile, and skips one that was removed', async () => {
    const sounds = [sound(1), sound(2)]
    const tools = meter(sounds)
    vi.mocked(tools.measure).mockImplementationOnce(async () => {
      sounds.splice(0, 2, sound(1, { start_ms: 500, end_ms: 900 }))
      return { duration_ms: 1000, measured_lufs: -5, peak_db: 0 }
    })
    expect(await levelAssets([sound(1), sound(2)], tools, run())).toEqual({ leveled: 1, failed: [] })
    expect(tools.saveMeasures).toHaveBeenCalledTimes(1)
    expect(tools.saveMeasures).toHaveBeenCalledWith(expect.objectContaining({ start_ms: 500 }), expect.objectContaining({ measured_lufs: -20 }))
  })
})

it('counts the sounds that the new tags would not fit', () => {
  const full = Array.from({ length: 12 }, (_, i) => `t${i}`)
  const sounds = [sound(1, { tags: full }), sound(2)]
  expect(countOverTagLimit(sounds, ['novo'], [])).toBe(1)
  expect(countOverTagLimit(sounds, ['T0'], [])).toBe(0)
  expect(countOverTagLimit(sounds, ['novo'], ['t1'])).toBe(0)
  expect(splitTags(' Casa, ,casa,Mar ', ['CASA'])).toEqual(['CASA', 'Mar'])
})

it('selects the rows between two, either way', () => {
  expect(rangeOf([5, 6, 7, 8], 7, 5)).toEqual([5, 6, 7])
  expect(rangeOf([5, 6, 7, 8], 6, 8)).toEqual([6, 7, 8])
  expect(rangeOf([5, 6], 99, 6)).toEqual([6])
  expect(rangeOf([5, 6], null, 5)).toEqual([5])
})
