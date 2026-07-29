import { expect, it } from 'vitest'
import { eyelids, fibresPath, slitPath } from './title-eye-shapes'

const numbers = (path: string) => (path.match(/-?[\d.]+/g) ?? []).map(Number)

it('opens the eyelids apart, the upper one further, and never joins them', () => {
  const height = (open: number) => {
    const values = numbers(eyelids(open).opening)
    return { top: Math.min(...values.filter((_, i) => i % 2)), bottom: Math.max(...values.filter((_, i) => i % 2)) }
  }
  const [closed, half, wide] = [0, 0.5, 1].map(height)
  expect(closed.top).toBeLessThan(0)
  expect(closed.bottom).toBeGreaterThan(0)
  expect(half.top).toBeLessThan(closed.top)
  expect(wide.top).toBeLessThan(half.top)
  expect(-wide.top).toBeGreaterThan(wide.bottom)
})

it('draws the slit and the fibres without a broken number', () => {
  expect(slitPath(2, 9)).toContain('M0 -9.00')
  const fibres = fibresPath(40, 3, 12, 0)
  expect(fibres.match(/M/g)).toHaveLength(40)
  expect(numbers(fibres).every((value) => Math.abs(value) <= 12)).toBe(true)
  expect(slitPath(2, 9) + fibres).not.toMatch(/NaN|undefined/)
})
