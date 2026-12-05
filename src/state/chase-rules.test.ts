import { beforeEach, describe, expect, it } from 'vitest'
import { canMove, chaseReducer, dangerOf, NO_CHASE } from './chase-rules'
import type { ChaseEvent, ChaseMemory, ChaseState } from './chase-rules'
import { useChaseStore } from './chase.store'
import { useMythosStore } from './mythos.store'
import { CHASE_DISTANCES } from '../shared/types/chase.types'

const after = (...events: ChaseEvent[]): ChaseState => events.reduce(chaseReducer, NO_CHASE)
const start: ChaseEvent = { type: 'chase_started' }
const closer: ChaseEvent = { type: 'distance_changed', delta: -1 }
const farther: ChaseEvent = { type: 'distance_changed', delta: 1 }
const memory: ChaseMemory = { level: 2, sceneId: 7, playlist: null, music: [{ id: 4, gain: 1 }], hasStems: false }

describe('the distance', () => {
  it('starts at 3 and never leaves the route', () => {
    expect(after(start)).toMatchObject({ isActive: true, distance: 3, round: 1 })
    expect(after(start, closer, closer, closer, closer).distance).toBe(1)
    expect(after(start, farther, farther, farther).distance).toBe(5)
    const near = after(start, closer, closer)
    expect(chaseReducer(near, closer)).toBe(near)
    expect([canMove(near, -1), canMove(near, 1)]).toEqual([false, true])
  })

  it('goes straight to a step, and may be chosen before the start', () => {
    expect(after({ type: 'distance_changed', distance: 5 }, start).distance).toBe(5)
    expect(after(start, { type: 'distance_changed', distance: 1 }).distance).toBe(1)
    expect(after({ type: 'chase_started', distance: 2 }).distance).toBe(2)
  })

  it('has three degrees of danger', () => {
    expect(CHASE_DISTANCES.map(dangerOf)).toEqual(['reach', 'near', 'near', 'far', 'far'])
  })
})

it('keeps the role and the place that were chosen, and changes them on the way', () => {
  const chosen = after({ type: 'role_set', role: 'pursue' }, { type: 'style_set', style: 'vehicle' }, start)
  expect(chosen).toMatchObject({ role: 'pursue', style: 'vehicle' })
  expect(chaseReducer(chosen, { type: 'style_set', style: 'cosmic' })).toMatchObject({ isActive: true, style: 'cosmic' })
  expect(after({ type: 'chase_started', role: 'pursue', style: 'underground' })).toMatchObject({ role: 'pursue', style: 'underground' })
  expect(chaseReducer(chosen, { type: 'role_set', role: 'pursue' })).toBe(chosen)
})

it('does not start twice, and so does not forget what was heard before', () => {
  const running = after({ ...start, memory }, closer)
  expect(chaseReducer(running, start)).toBe(running)
  expect(running.memory).toEqual(memory)
})

it('counts the rounds only during the chase', () => {
  expect(after({ type: 'round_advanced' })).toBe(NO_CHASE)
  expect(after(start, { type: 'round_advanced' }).round).toBe(2)
})

describe('barriers and hazards', () => {
  it('keep the distance, unless the Keeper wants it to change', () => {
    expect(after(start, { type: 'obstacle_failed' })).toMatchObject({ distance: 3, lastEvent: 'obstacle_failed' })
    expect(after(start, { type: 'obstacle_cleared' })).toMatchObject({ distance: 3, lastEvent: 'obstacle_cleared' })
  })

  it('cost ground to who fled and to who hunted', () => {
    const hunt: ChaseEvent = { type: 'chase_started', role: 'pursue' }
    expect(after(start, { type: 'obstacle_failed', movesDistance: true }).distance).toBe(2)
    expect(after(start, { type: 'obstacle_cleared', movesDistance: true }).distance).toBe(4)
    expect(after(hunt, { type: 'obstacle_failed', movesDistance: true }).distance).toBe(4)
    expect(after(hunt, { type: 'obstacle_cleared', movesDistance: true }).distance).toBe(2)
  })

  it('follow the choice of the Keeper, which the event may overrule', () => {
    const moving: ChaseEvent = { type: 'obstacles_move_set', obstaclesMove: true }
    expect(after(moving, start, { type: 'obstacle_failed' }).distance).toBe(2)
    expect(after(moving, start, { type: 'obstacle_failed', movesDistance: false }).distance).toBe(3)
  })

  it('tell two in a row apart, and mean nothing without a chase', () => {
    expect(after(start, { type: 'obstacle_failed' }, { type: 'obstacle_failed' }).happenings).toBe(2)
    expect(after({ type: 'obstacle_failed' })).toBe(NO_CHASE)
    expect(after({ type: 'obstacle_cleared' })).toBe(NO_CHASE)
  })
})

describe('the end', () => {
  it('says how it went, and is ready for another one', () => {
    for (const outcome of ['escaped', 'caught'] as const) {
      expect(after({ ...start, memory }, closer, { type: 'chase_ended', outcome }))
        .toMatchObject({ isActive: false, distance: 3, round: 0, lastEvent: outcome, memory: null })
    }
    expect(after(start, { type: 'obstacle_failed' }, { type: 'chase_ended', outcome: 'aborted' })).toMatchObject({ isActive: false, lastEvent: null })
    expect(after({ type: 'chase_ended', outcome: 'caught' })).toBe(NO_CHASE)
  })

  it('comes with the screen, and another investigation forgets the choices', () => {
    expect(after({ type: 'role_set', role: 'pursue' }, start, { type: 'screen_left' })).toMatchObject({ isActive: false, role: 'pursue', lastEvent: null })
    expect(after({ type: 'role_set', role: 'pursue' }, start, { type: 'reset' })).toBe(NO_CHASE)
  })
})

describe('the Mythos Meter', () => {
  beforeEach(() => {
    useChaseStore.setState(useChaseStore.getInitialState(), true)
    useMythosStore.setState(useMythosStore.getInitialState(), true)
  })
  const run = (...events: ChaseEvent[]) => {
    for (const event of events) useChaseStore.getState().dispatch(event)
    return useMythosStore.getState()
  }

  it('goes to III when they are caught, out of the vacuum too', () => {
    useMythosStore.getState().dispatch({ type: 'vacuum_started' })
    expect(run(start, { type: 'chase_ended', outcome: 'caught' })).toMatchObject({ level: 3, isVacuum: false })
  })

  it('goes back to what it was when they escape', () => {
    run({ ...start, memory })
    useMythosStore.getState().dispatch({ type: 'level_set', level: 3 })
    expect(run({ type: 'chase_ended', outcome: 'escaped' }).level).toBe(2)
  })

  it('stays when the chase is called off, or was not on', () => {
    expect(run({ ...start, memory }, { type: 'chase_ended', outcome: 'aborted' }).level).toBe(1)
    expect(run({ type: 'chase_ended', outcome: 'caught' }).level).toBe(1)
  })
})
