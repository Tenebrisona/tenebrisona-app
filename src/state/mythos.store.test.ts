import { beforeEach, expect, it, vi } from 'vitest'
import { CALM } from './mythos-rules'
import { useMythosStore } from './mythos.store'

const store = () => useMythosStore.getState()
beforeEach(() => useMythosStore.setState(useMythosStore.getInitialState()))

it('goes on working after a reset', () => {
  store().dispatch({ type: 'level_set', level: 3 })
  store().dispatch({ type: 'push_started' })
  store().dispatch({ type: 'reset' })
  expect(store()).toMatchObject(CALM)
  store().dispatch({ type: 'vacuum_started' })
  expect(store()).toMatchObject({ level: 1, isVacuum: true })
})

/** The session writes in the timeline and changes the sound at each notification. */
it('notifies only when something changes', () => {
  const listener = vi.fn()
  const unsubscribe = useMythosStore.subscribe(listener)
  store().dispatch({ type: 'level_set', level: 1 })
  store().dispatch({ type: 'vacuum_ended' })
  store().dispatch({ type: 'push_ended', result: 'fail' })
  store().dispatch({ type: 'screen_left' })
  expect(listener).not.toHaveBeenCalled()
  store().dispatch({ type: 'level_set', level: 2 })
  expect(listener).toHaveBeenCalledTimes(1)
  unsubscribe()
})
