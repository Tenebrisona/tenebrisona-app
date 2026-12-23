import { describe, expect, it } from 'vitest'
import { boutFromRoll, rollD10 } from './bout-table'

describe('boutFromRoll', () => {
  it.each([
    [1, 'amnesia'],
    [2, 'psychosomatic_disability'],
    [3, 'violence'],
    [4, 'paranoia'],
    [5, 'significant_person'],
    [6, 'faint'],
    [7, 'flee'],
    [8, 'hysteria'],
    [9, 'phobia'],
    [10, 'mania']
  ])('maps %i to %s', (roll, kind) => {
    expect(boutFromRoll(roll)).toBe(kind)
  })

  it.each([0, 11, -1, 1.5, Number.NaN, Number.POSITIVE_INFINITY])('rejects %s', (roll) => {
    expect(() => boutFromRoll(roll)).toThrow(RangeError)
  })
})

describe('rollD10', () => {
  it('returns 1 at the lowest random value', () => {
    expect(rollD10(() => 0)).toBe(1)
  })

  it('returns 10 at the highest random value', () => {
    expect(rollD10(() => 1 - Number.EPSILON)).toBe(10)
  })

  it('changes face at each tenth', () => {
    expect(rollD10(() => 0.0999)).toBe(1)
    expect(rollD10(() => 0.1)).toBe(2)
  })

  it('stays within 1..10 with the default source', () => {
    const roll = rollD10()
    expect(Number.isInteger(roll)).toBe(true)
    expect(roll).toBeGreaterThanOrEqual(1)
    expect(roll).toBeLessThanOrEqual(10)
  })
})
