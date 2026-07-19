import { expect, it } from 'vitest'
import { pickInvestigation } from './resume'

const list = [
  { id: 1, archived: 0 as const, created_at: '2026-10-01 20:00:00' },
  { id: 2, archived: 0 as const, created_at: '2026-11-01 20:00:00' },
  { id: 3, archived: 0 as const, created_at: '2026-11-01 20:00:00' },
  { id: 4, archived: 1 as const, created_at: '2026-12-01 20:00:00' }
]

it('prefers the last one opened, and then the newest', () => {
  expect(pickInvestigation(list, 1)?.id).toBe(1)
  expect(pickInvestigation(list, null)?.id).toBe(3)
})

it('goes to the next one when the last was archived or deleted', () => {
  expect(pickInvestigation(list, 4)?.id).toBe(3)
  expect(pickInvestigation(list, 99)?.id).toBe(3)
})

it('has nothing to continue without an active investigation', () => {
  expect(pickInvestigation([], 1)).toBeNull()
  expect(pickInvestigation([list[3]], 4)).toBeNull()
})
