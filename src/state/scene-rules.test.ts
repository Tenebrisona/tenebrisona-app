import { describe, expect, it } from 'vitest'
import type { SceneStep } from '../shared/types/investigation.types'
import { advanceRun, cancelRun, EFFECT_LEAD, startRun, stepAccepts, timeToNext } from './scene-rules'

const stop = (delay_ms: number): SceneStep => ({ kind: 'stop_all', delay_ms })
const effect = (delay_ms: number): SceneStep => ({ kind: 'effect', asset_id: 1, delay_ms })

it('adds the delays up', () => {
  expect(startRun([stop(0), stop(100), stop(200), stop(1500)]).times).toEqual([0, 0.1, 0.3, 1.8])
  expect(startRun([]).status).toBe('done')
})

describe('advanceRun', () => {
  it('takes each step once, exactly on time', () => {
    const start = startRun([stop(0), stop(2000), stop(0), stop(1000)])
    const first = advanceRun(start, 0)
    expect(first.due).toEqual([0])
    expect(advanceRun(first.run, 1.999)).toEqual({ run: first.run, due: [] })
    const second = advanceRun(first.run, 2)
    expect(second.due).toEqual([1, 2])
    expect(second.run).toMatchObject({ next: 3, status: 'running' })
    const last = advanceRun(second.run, 3)
    expect(last).toMatchObject({ due: [3], run: { status: 'done' } })
    expect(advanceRun(last.run, 99).due).toEqual([])
  })

  it('catches up in order after a stall', () => {
    expect(advanceRun(startRun([stop(0), effect(1000), stop(1000)]), 60)).toMatchObject({ due: [0, 1, 2], run: { status: 'done' } })
  })

  it('takes effects early, but never before the previous step', () => {
    const run = startRun([effect(1000)])
    expect(advanceRun(run, 1 - EFFECT_LEAD - 0.001).due).toEqual([])
    expect(advanceRun(run, 1 - EFFECT_LEAD).due).toEqual([0])
    expect(advanceRun(startRun([stop(1000), effect(0)]), 1 - EFFECT_LEAD).due).toEqual([])
  })
})

it('says how long to wait for the next step', () => {
  const run = startRun([stop(2000)])
  expect(timeToNext(run, 0.5)).toBe(1.5)
  expect(timeToNext(run, 5)).toBe(0)
  expect(timeToNext(advanceRun(run, 2).run, 2)).toBeNull()
  expect(timeToNext(cancelRun(run), 0)).toBeNull()
})

it('takes no step after a cancel, and does not cancel what is over', () => {
  const canceled = cancelRun(startRun([stop(0), stop(0)]))
  expect(advanceRun(canceled, 99)).toEqual({ run: canceled, due: [] })
  const done = advanceRun(startRun([stop(0)]), 0).run
  expect(cancelRun(done)).toBe(done)
})

it('accepts only the types that a step can play', () => {
  const types = ['music', 'ambience', 'sfx', 'voice'] as const
  expect(types.map((type) => stepAccepts('effect', type))).toEqual([false, false, true, true])
  expect(types.map((type) => stepAccepts('loop_stop', type))).toEqual([true, true, false, false])
})
