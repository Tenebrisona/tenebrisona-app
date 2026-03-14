import { describe, expect, it } from 'vitest'
import { CEILING, ceilingCurve } from './limiter'

describe('ceilingCurve', () => {
  const curve = ceilingCurve()
  const at = (x: number) => curve[Math.round(((x + 1) / 2) * (curve.length - 1))]

  it('does not change normal levels', () => {
    for (const x of [-0.9, -0.5, 0, 0.25, 0.9]) expect(at(x)).toBeCloseTo(x, 3)
  })

  it('stays under the ceiling, always rising', () => {
    expect(Math.max(...curve)).toBeLessThanOrEqual(CEILING)
    expect(Math.min(...curve)).toBeGreaterThanOrEqual(-CEILING)
    expect(curve.every((value, i) => i === 0 || value >= curve[i - 1])).toBe(true)
  })
})
