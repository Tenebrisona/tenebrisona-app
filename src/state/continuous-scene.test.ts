import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { NEW_BAG, activeLayers, activeStems, activeStings, changeLayers, createStingScheduler, drawSting, hasMythosLevel, levelFadeSeconds, mixScene, mixSignal, musicSourceOf, PREPARED_MIX, stemGain, stingWait, toggleMythosLevel } from './continuous-scene'
import { ALL_MYTHOS_MASK } from '../shared/types/investigation.types'
import type { AssetType, ContinuousScene, SceneLayer } from '../shared/types/investigation.types'

const layer = (asset_id: number, enabled: 0 | 1 = 1, levels_mask = 7): SceneLayer => ({ asset_id, volume: 0.5, enabled, levels_mask })
const TYPES: Record<number, AssetType> = { 1: 'ambience', 2: 'music', 3: 'sfx', 4: 'voice', 5: 'ambience' }
const typeOf = (id: number) => TYPES[id]

it('leaves out what is off, gone, or of another type by now', () => {
  const all = [layer(1), layer(2), layer(3), layer(4), layer(5, 0), layer(9)]
  expect(activeLayers(all, typeOf).map(({ asset_id }) => asset_id)).toEqual([1])
  expect(activeStings(all, typeOf).map(({ asset_id }) => asset_id)).toEqual([3, 4])
  expect(activeStems(all, typeOf).map(({ asset_id }) => asset_id)).toEqual([2])
})

describe('the levels of the Mythos Meter', () => {
  const levelsOf = (mask: number) => ([1, 2, 3] as const).filter((level) => hasMythosLevel(mask, level))

  it('are one bit each', () => {
    expect([1, 2, 3, 4, 5, 6, ALL_MYTHOS_MASK].map(levelsOf)).toEqual([[1], [2], [1, 2], [3], [1, 3], [2, 3], [1, 2, 3]])
  })

  it('go in and out, and the last one stays', () => {
    expect(toggleMythosLevel(7, 1)).toBe(6)
    expect(toggleMythosLevel(6, 1)).toBe(7)
    expect(toggleMythosLevel(6, 3)).toBe(2)
    for (const [mask, level] of [[1, 1], [2, 2], [4, 3]] as const) expect(toggleMythosLevel(mask, level)).toBe(mask)
  })

  it('choose the layers, the stings and the stems', () => {
    const ids = (list: SceneLayer[]) => list.map(({ asset_id }) => asset_id)
    const all = [layer(1, 1, 1), layer(5, 1, 6), layer(3, 1, 4), layer(4), layer(2, 1, 6)]
    expect(([1, 2, 3] as const).map((level) => ids(activeLayers(all, typeOf, level)))).toEqual([[1], [5], [5]])
    expect(([1, 2, 3] as const).map((level) => ids(activeStings(all, typeOf, level)))).toEqual([[4], [4], [3, 4]])
    expect(([1, 2, 3] as const).map((level) => ids(activeStems(all, typeOf, level)))).toEqual([[], [2], [2]])
    expect(([1, 2, 3] as const).map((level) => stemGain(layer(2, 1, 6), level, 0.8))).toEqual([0, 0.4, 0.4])
  })

  it('bring the stings sooner only when the scene asks, and never under the shortest wait', () => {
    const scene = { sting_min_interval_s: 2, sting_max_interval_s: 20, sting_mythos_scale: 1 } as const
    expect(stingWait(scene, 1)).toEqual({ minSeconds: 2, maxSeconds: 20 })
    expect(stingWait(scene, 2)).toEqual({ minSeconds: 1.3, maxSeconds: 13 })
    expect(stingWait(scene, 3)).toEqual({ minSeconds: 1, maxSeconds: 8 })
    expect(stingWait({ ...scene, sting_mythos_scale: 0 }, 3)).toEqual({ minSeconds: 2, maxSeconds: 20 })
  })

  it('change in the time of the scene, up to the echo of the meter', () => {
    expect([500, 2500, 8000].map((crossfade_ms) => levelFadeSeconds({ crossfade_ms }))).toEqual([0.5, 2.5, 3])
  })
})

it('takes the music from the stems when the scene has them, whatever the mode says', () => {
  expect(musicSourceOf({ use_music_stems: 1, music_mode: 'track' })).toBe('stems')
  expect(musicSourceOf({ use_music_stems: 0, music_mode: 'track' })).toBe('track')
})

it('tells what leaves, what stays and what comes in', () => {
  expect(changeLayers([1, 2], [layer(2), layer(3)])).toEqual({ leaving: [1], staying: [layer(2)], entering: [layer(3)] })
  expect(changeLayers([], [])).toEqual({ leaving: [], staying: [], entering: [] })
})

describe('drawing a sting', () => {
  /** The same numbers every time, spread from 0 to 1. */
  const sequence = () => {
    let seed = 7
    return () => (seed = (seed * 16807) % 2147483647) / 2147483647
  }

  it('plays each one once in a round, and never the same twice in a row', () => {
    for (const ids of [[1, 2], [1, 2, 3, 4, 5]]) {
      const random = sequence()
      const drawn: number[] = []
      let bag = NEW_BAG
      for (let i = 0; i < 200; i++) {
        const next = drawSting(bag, ids, random)!
        drawn.push(next.id)
        bag = next.bag
      }
      expect(drawn.some((id, i) => id === drawn[i - 1])).toBe(false)
      const counts = ids.map((id) => drawn.filter((other) => other === id).length)
      expect(Math.max(...counts) - Math.min(...counts)).toBeLessThanOrEqual(1)
    }
  })

  it('repeats the only one there is, and draws nothing from nothing', () => {
    const first = drawSting(NEW_BAG, [3], Math.random)!
    expect(drawSting(first.bag, [3], Math.random)?.id).toBe(3)
    expect(drawSting(NEW_BAG, [], Math.random)).toBeNull()
  })

  it('goes on when one leaves the pool in the middle of a round', () => {
    expect(drawSting({ rest: [1, 2], last: 3 }, [2, 3], () => 0)?.id).toBe(2)
    expect(drawSting({ rest: [3], last: 3 }, [2, 3], () => 0)?.id).toBe(2)
  })
})

describe('the scheduler', () => {
  beforeEach(() => void vi.useFakeTimers())
  afterEach(() => void vi.useRealTimers())

  const setUp = (random = () => 0.5) => {
    const strike = vi.fn<(id: number) => void>()
    const scheduler = createStingScheduler({ random, strike })
    scheduler.start({ ids: [1, 2, 3], minSeconds: 10, maxSeconds: 20 })
    return { scheduler, strike }
  }

  it.each([[0, 10_000], [0.5, 15_000], [0.999999, 20_000]])('waits a time drawn between both ends (%d)', (draw, ms) => {
    const { strike } = setUp(() => draw)
    vi.advanceTimersByTime(ms - 100)
    expect(strike).not.toHaveBeenCalled()
    vi.advanceTimersByTime(100)
    expect(strike).toHaveBeenCalledTimes(1)
    vi.advanceTimersByTime(ms)
    expect(strike).toHaveBeenCalledTimes(2)
  })

  it('holds everything in the vacuum, and then waits again from the start', () => {
    const { scheduler, strike } = setUp()
    vi.advanceTimersByTime(14_000)
    scheduler.hold(true)
    vi.advanceTimersByTime(100_000)
    expect(scheduler.strikeNow()).toBeNull()
    expect(strike).not.toHaveBeenCalled()
    scheduler.hold(false)
    vi.advanceTimersByTime(14_000)
    expect(strike).not.toHaveBeenCalled()
    vi.advanceTimersByTime(1000)
    expect(strike).toHaveBeenCalledTimes(1)
  })

  it('stays held through a change of scene', () => {
    const { scheduler, strike } = setUp()
    scheduler.hold(true)
    scheduler.start({ ids: [4], minSeconds: 1, maxSeconds: 1 })
    vi.advanceTimersByTime(10_000)
    expect(strike).not.toHaveBeenCalled()
  })

  it('strikes at once, drawn or chosen, and starts the wait over', () => {
    const { scheduler, strike } = setUp()
    vi.advanceTimersByTime(14_000)
    expect(scheduler.strikeNow(2)).toBe(2)
    expect(scheduler.strikeNow(9)).toBeNull()
    vi.advanceTimersByTime(14_000)
    expect(strike.mock.calls).toEqual([[2]])
    expect(scheduler.strikeNow()).not.toBe(2)
    expect(strike).toHaveBeenCalledTimes(2)
  })

  it('goes on with the wait at another pace, and remembers the last one', () => {
    const { scheduler, strike } = setUp()
    vi.advanceTimersByTime(15_000)
    const [[last]] = strike.mock.calls
    vi.advanceTimersByTime(3000)
    scheduler.change({ ids: [1, 2, 3], minSeconds: 4, maxSeconds: 8 })
    // 15 s became 6, and 3 of them are gone
    vi.advanceTimersByTime(2900)
    expect(strike).toHaveBeenCalledTimes(1)
    vi.advanceTimersByTime(100)
    expect(strike).toHaveBeenCalledTimes(2)
    expect(strike.mock.calls[1][0]).not.toBe(last)
  })

  it('does not strike on the change itself, and rests while the level has no stings', () => {
    const { scheduler, strike } = setUp()
    vi.advanceTimersByTime(14_000)
    scheduler.change({ ids: [1, 2], minSeconds: 4, maxSeconds: 8 })
    vi.advanceTimersByTime(900)
    expect(strike).not.toHaveBeenCalled()
    scheduler.change({ ids: [], minSeconds: 4, maxSeconds: 8 })
    vi.advanceTimersByTime(60_000)
    expect(strike).not.toHaveBeenCalled()
    scheduler.change({ ids: [1, 2], minSeconds: 4, maxSeconds: 8 })
    vi.advanceTimersByTime(6000)
    expect(strike).toHaveBeenCalledTimes(1)
  })

  it('never strikes again after it stops', () => {
    const { scheduler, strike } = setUp()
    scheduler.stop()
    vi.advanceTimersByTime(100_000)
    expect(scheduler.strikeNow()).toBeNull()
    expect(strike).not.toHaveBeenCalled()
    expect(vi.getTimerCount()).toBe(0)
  })
})

describe('the mix of the Keeper', () => {
  const prepared = {
    ambience_layers: [layer(1), layer(5, 0)], music_stems: [layer(2), layer(6, 0)], stings: [layer(3)], sting_min_interval_s: 20, sting_max_interval_s: 50
  } as ContinuousScene

  it('changes nothing until it is touched', () => {
    expect(mixScene(prepared, PREPARED_MIX)).toEqual(prepared)
    expect(mixSignal(prepared, PREPARED_MIX)).toBe('prepared')
  })

  it('turns ambiences on and off, and keeps a stem that it mutes in step', () => {
    const mix = { ...PREPARED_MIX, layers: { 1: { volume: 0.5, isOn: false }, 5: { volume: 0.9, isOn: true }, 2: { volume: 0.5, isOn: false }, 6: { volume: 0.3, isOn: true } } }
    const { ambience_layers, music_stems } = mixScene(prepared, mix)
    expect(ambience_layers).toMatchObject([{ enabled: 0 }, { enabled: 1, volume: 0.9 }])
    expect(music_stems).toMatchObject([{ enabled: 1, volume: 0 }, { enabled: 1, volume: 0.3 }])
    expect(mixSignal(prepared, mix)).toBe('changed')
    expect(mixSignal(prepared, { ...mix, areStingsPaused: true })).toBe('paused')
    // Put back by hand, it is as it was prepared
    expect(mixSignal(prepared, { ...PREPARED_MIX, layers: { 1: { volume: 0.5, isOn: true } } })).toBe('prepared')
  })

  it('makes it all louder and more frequent, or calmer, and never over the whole volume', () => {
    const at = (intensity: number) => mixScene(prepared, { ...PREPARED_MIX, intensity })
    expect(at(0)).toMatchObject({ ambience_layers: [{ volume: 0.125 }, {}], stings: [{ volume: 0.125 }], sting_min_interval_s: 50, sting_max_interval_s: 125 })
    expect(at(1)).toMatchObject({ ambience_layers: [{ volume: 0.8 }, {}], sting_min_interval_s: 8, sting_max_interval_s: 20 })
    const loud = { ...prepared, stings: [{ ...layer(3), volume: 0.9 }] }
    expect(mixScene(loud, { ...PREPARED_MIX, intensity: 1 }).stings[0].volume).toBe(1)
  })
})

it('draws no sting while the Keeper pauses them, but strikes the one that is asked for', () => {
  vi.useFakeTimers()
  const strike = vi.fn<(id: number) => void>()
  const scheduler = createStingScheduler({ random: () => 0.5, strike })
  scheduler.start({ ids: [1, 2], minSeconds: 10, maxSeconds: 20 })
  scheduler.pause(true)
  vi.advanceTimersByTime(100_000)
  expect(scheduler.strikeNow(2)).toBe(2)
  vi.advanceTimersByTime(100_000)
  expect(strike).toHaveBeenCalledTimes(1)
  scheduler.pause(false)
  vi.advanceTimersByTime(15_000)
  expect(strike).toHaveBeenCalledTimes(2)
  scheduler.stop()
  vi.useRealTimers()
})
