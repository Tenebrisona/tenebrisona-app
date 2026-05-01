import { describe, expect, it } from 'vitest'
import { CALM, isTense, tensionReducer } from './mythos-rules'
import type { Tension } from './mythos-rules'

const LEVELS = [1, 2, 3] as const
const at = (data: Partial<Tension>): Tension => ({ ...CALM, ...data })

describe('tensionReducer', () => {
  it('ends the vacuum on any level, including the current one', () => {
    for (const from of LEVELS) {
      for (const level of LEVELS) {
        const state = tensionReducer(at({ level: from, isVacuum: true }), { type: 'level_set', level })
        expect(state).toEqual(at({ level }))
      }
    }
  })

  it('keeps the level during the vacuum and after it', () => {
    const vacuum = tensionReducer(at({ level: 3 }), { type: 'vacuum_started' })
    expect(vacuum).toEqual(at({ level: 3, isVacuum: true }))
    expect(tensionReducer(vacuum, { type: 'vacuum_ended' })).toEqual(at({ level: 3 }))
  })

  it('never has a vacuum and a pushed roll together', () => {
    expect(tensionReducer(at({ isVacuum: true }), { type: 'push_started' })).toEqual(at({ isPushing: true }))
    expect(tensionReducer(at({ isPushing: true }), { type: 'vacuum_started' })).toEqual(at({ isVacuum: true }))
  })

  it('remembers how the pushed roll ended, until the next one', () => {
    const failed = tensionReducer(at({ isPushing: true }), { type: 'push_ended', result: 'fail' })
    expect(failed).toEqual(at({ lastPush: 'fail' }))
    expect(tensionReducer(failed, { type: 'push_started' }).lastPush).toBeNull()
    expect(tensionReducer(at({ isPushing: true }), { type: 'push_ended', result: null })).toEqual(CALM)
  })

  it('lets go of what was held when the screen closes, but keeps the level', () => {
    expect(tensionReducer(at({ level: 2, isVacuum: true }), { type: 'screen_left' })).toEqual(at({ level: 2 }))
    expect(tensionReducer(at({ level: 2, isPushing: true }), { type: 'screen_left' })).toEqual(at({ level: 2 }))
    expect(tensionReducer(at({ level: 3, isVacuum: true }), { type: 'reset' })).toEqual(CALM)
  })

  it('returns the same state when nothing changes', () => {
    const state = at({ level: 2 })
    expect(tensionReducer(state, { type: 'level_set', level: 2 })).toBe(state)
    expect(tensionReducer(state, { type: 'vacuum_ended' })).toBe(state)
    expect(tensionReducer(state, { type: 'push_ended', result: 'fail' })).toBe(state)
    expect(tensionReducer(state, { type: 'screen_left' })).toBe(state)
  })
})

it('is tense above the level where a session starts', () => {
  expect(LEVELS.map((level) => isTense(at({ level })))).toEqual([false, true, true])
})
