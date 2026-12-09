import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { FILL_INTERVAL, HORIZON, between, pick, startLookAhead } from './noise'

describe('startLookAhead', () => {
  let clock = 0
  let times: number[] = []

  const every = (gap: number) => (time: number) => {
    times.push(time)
    return time + gap
  }
  const advance = (seconds: number) => {
    for (let elapsed = 0; elapsed < seconds; elapsed += FILL_INTERVAL) {
      clock += FILL_INTERVAL
      vi.advanceTimersByTime(FILL_INTERVAL * 1000)
    }
  }

  beforeEach(() => {
    vi.useFakeTimers()
    clock = 0
    times = []
  })
  afterEach(() => {
    vi.useRealTimers()
  })

  it('fills the horizon at once, before any timer runs', () => {
    startLookAhead({ now: () => clock, first: 0, next: every(0.5) })
    expect(HORIZON).toBeGreaterThanOrEqual(1.2)
    expect(times).toEqual([0, 0.5, 1])
  })

  it('keeps exact gaps while the timer tops it up', () => {
    startLookAhead({ now: () => clock, first: 0, next: every(0.5) })
    advance(5)
    expect(times).toEqual(times.map((_, i) => i * 0.5))
    expect(times.at(-1)).toBeGreaterThanOrEqual(5 + HORIZON - 0.5)
  })

  it('does not lose the beat when the timer runs only once per second', () => {
    startLookAhead({ now: () => clock, first: 0, next: every(0.4) })
    for (let i = 0; i < 5; i++) {
      clock += 1
      vi.advanceTimersByTime(FILL_INTERVAL * 1000)
    }
    times.forEach((time, i) => expect(time).toBeCloseTo(i * 0.4))
  })

  it('resumes from now after a long stall, without a burst of missed events', () => {
    startLookAhead({ now: () => clock, first: 0, next: every(0.5) })
    const before = times.length
    clock = 60
    vi.advanceTimersByTime(FILL_INTERVAL * 1000)
    expect(times.slice(before)).toEqual([60, 60.5, 61])
  })

  it('takes back what is still ahead and fills it again at once, without touching what is close', () => {
    let gap = 0.5
    const schedule = startLookAhead({ now: () => clock, first: 0, next: (time) => { times.push(time); return time + gap } })
    advance(1)
    const before = times.length
    const told: number[][] = []
    schedule.redo(1.05, (first, count) => {
      told.push([first, count])
      gap = 0.25
    })
    expect(told).toEqual([[1.5, 2]])
    expect(times.slice(before)).toEqual([1.5, 1.75, 2, 2.25])
    advance(1)
    expect(times.slice(before)).toEqual(times.slice(before).map((_, i) => 1.5 + i * 0.25))
  })

  it('schedules nothing and leaves no timer after stop', () => {
    const schedule = startLookAhead({ now: () => clock, first: 0, next: every(0.5) })
    expect(vi.getTimerCount()).toBe(1)
    schedule.stop()
    schedule.stop()
    const before = times.length
    expect(vi.getTimerCount()).toBe(0)
    advance(5)
    expect(times).toHaveLength(before)
    expect(schedule.isDone()).toBe(true)
  })

  it('clears its own timer after the last event', () => {
    let left = 6
    const schedule = startLookAhead({
      now: () => clock,
      first: 0,
      next: (time) => {
        times.push(time)
        left--
        return left > 0 ? time + 0.5 : null
      }
    })
    expect(schedule.isDone()).toBe(false)
    advance(5)
    expect(times).toHaveLength(6)
    expect(schedule.isDone()).toBe(true)
    expect(vi.getTimerCount()).toBe(0)
  })

  it('schedules up to the end with no timer when rendering offline', () => {
    const schedule = startLookAhead({ now: () => 0, first: 0, next: every(1), until: 10 })
    expect(times).toHaveLength(10)
    expect(schedule.isDone()).toBe(true)
    expect(vi.getTimerCount()).toBe(0)
  })
})

describe('random helpers', () => {
  it('stays inside the range and the list at both extremes', () => {
    expect(between(() => 0, 2, 5)).toBe(2)
    expect(between(() => 1, 2, 5)).toBe(5)
    expect(pick(() => 0, ['a', 'b'])).toBe('a')
    expect(pick(() => 1, ['a', 'b'])).toBe('b')
  })
})
