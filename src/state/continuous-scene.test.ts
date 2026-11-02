import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { NEW_BAG, activeLayers, activeStings, changeLayers, createStingScheduler, drawSting } from './continuous-scene'
import type { AssetType, SceneLayer } from '../shared/types/investigation.types'

const layer = (asset_id: number, enabled: 0 | 1 = 1): SceneLayer => ({ asset_id, volume: 0.5, enabled })
const TYPES: Record<number, AssetType> = { 1: 'ambience', 2: 'music', 3: 'sfx', 4: 'voice', 5: 'ambience' }
const typeOf = (id: number) => TYPES[id]

it('leaves out what is off, gone, or of another type by now', () => {
  const all = [layer(1), layer(2), layer(3), layer(4), layer(5, 0), layer(9)]
  expect(activeLayers(all, typeOf).map(({ asset_id }) => asset_id)).toEqual([1])
  expect(activeStings(all, typeOf).map(({ asset_id }) => asset_id)).toEqual([3, 4])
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

  it('never strikes again after it stops', () => {
    const { scheduler, strike } = setUp()
    scheduler.stop()
    vi.advanceTimersByTime(100_000)
    expect(scheduler.strikeNow()).toBeNull()
    expect(strike).not.toHaveBeenCalled()
    expect(vi.getTimerCount()).toBe(0)
  })
})
