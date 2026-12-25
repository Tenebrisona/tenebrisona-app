import { expect, it, vi } from 'vitest'
import type { Asset } from '../../shared/types/investigation.types'
import { NEW_ASSET } from '../../shared/testing/new-asset'
import { fillDurations, needsDuration, nextUnmeasured } from './durations'

// It would create the AudioContext, and the reader of the test takes its place
vi.mock('../../audio/AssetSource', () => ({ openMedia: vi.fn(), releaseMedia: vi.fn() }))

const sound = (id: number, change: Partial<Asset> = {}): Asset => ({ ...NEW_ASSET, id, title: `${id}`, type: 'sfx', file_path: null, ...change })

it('reads what is in view first, one at a time, and never retries a failure', async () => {
  const assets = [sound(1), sound(2), sound(3, { missing_flag: 1 }), sound(4, { duration_ms: 5 })]
  const asked: number[] = []
  const save = vi.fn(async (id: number, duration_ms: number) => {
    assets[id - 1] = { ...assets[id - 1], duration_ms }
  })
  vi.spyOn(console, 'warn').mockImplementation(() => {})
  await fillDurations(() => nextUnmeasured(assets, new Set([2])), save, new AbortController().signal, async (id) => {
    asked.push(id)
    if (id === 2) throw new Error('unreadable')
    return 1000
  })
  expect(asked).toEqual([2, 1])
  expect(save).toHaveBeenCalledExactlyOnceWith(1, 1000)
  expect(needsDuration(assets[1])).toBe(false)
})
