import { expect, it } from 'vitest'
import { nextIndex } from './playlist-order'

it('goes in order, and only a loop starts again', () => {
  expect(nextIndex([7, 8], { itemId: 7, index: 0 }, 'oneshot')).toBe(1)
  expect(nextIndex([7, 8], { itemId: 8, index: 1 }, 'oneshot')).toBeNull()
  expect(nextIndex([7, 8], { itemId: 8, index: 1 }, 'loop')).toBe(0)
  expect(nextIndex([7], { itemId: 7, index: 0 }, 'loop')).toBe(0)
})

it('follows changes made while a track plays', () => {
  expect(nextIndex([8, 9, 7], { itemId: 8, index: 1 }, 'oneshot')).toBe(1)
  expect(nextIndex([7, 9], { itemId: 8, index: 1 }, 'oneshot')).toBe(1)
  expect(nextIndex([7], { itemId: 8, index: 1 }, 'oneshot')).toBeNull()
  expect(nextIndex([], { itemId: 8, index: 0 }, 'loop')).toBeNull()
})
