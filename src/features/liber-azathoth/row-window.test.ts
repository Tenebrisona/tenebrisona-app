import { describe, expect, it } from 'vitest'
import { planRows, rowForKey } from './row-window'

const heights = Array.from({ length: 1000 }, (_, i) => (i % 2 ? 60 : 40))
const indices = (slots: { index: number }[]) => slots.map(({ index }) => index)
const total = (list: readonly number[]) => list.reduce((sum, height) => sum + height, 0)

describe('planRows', () => {
  it('mounts only what is near the view, plus both ends', () => {
    const slots = planRows(heights, { top: 20_000, height: 500 }, [])
    expect(slots.length).toBeLessThan(40)
    expect(indices(slots)).toEqual(expect.arrayContaining([0, 400, 405, 999]))
    expect(indices(slots)).not.toContain(100)
  })

  it('keeps every row where the whole list would have it', () => {
    let offset = 0
    let previous = -1
    for (const { index, gap } of planRows(heights, { top: 20_000, height: 500 }, [50, 700])) {
      expect(gap).toBe(total(heights.slice(previous + 1, index)))
      offset += gap + heights[index]
      expect(offset).toBe(total(heights.slice(0, index + 1)))
      previous = index
    }
    expect(offset).toBe(total(heights))
  })

  it('keeps a row far from the view with its neighbours, and ignores one that left the list', () => {
    const slots = planRows(heights, { top: 0, height: 500 }, [700, -1])
    expect(indices(slots)).toEqual(expect.arrayContaining([698, 699, 700, 701, 702]))
    expect(indices(slots)).not.toContain(703)
  })

  it('handles an empty list and a short one', () => {
    expect(planRows([], { top: 0, height: 500 }, [])).toEqual([])
    expect(indices(planRows([40, 40], { top: 0, height: 500 }, [0]))).toEqual([0, 1])
  })
})

describe('rowForKey, with 2000 sounds', () => {
  const heights = Array.from({ length: 2000 }, (_, i) => (i % 7 ? 48 : 68))
  const go = (key: string, from: number, view = 500) => rowForKey(key, from, heights, view)

  it('goes one row at a time, and stops at both ends', () => {
    expect(go('ArrowDown', 700)).toBe(701)
    expect(go('ArrowUp', 700)).toBe(699)
    expect(go('ArrowUp', 0)).toBe(0)
    expect(go('ArrowDown', 1999)).toBe(1999)
  })

  it('goes to the first and to the last', () => {
    expect(go('Home', 1234)).toBe(0)
    expect(go('End', 0)).toBe(1999)
  })

  it('goes as far as one view holds, by the height of the rows on the way', () => {
    for (const from of [0, 3, 1000]) {
      const to = go('PageDown', from)!
      expect(total(heights.slice(from, to + 1))).toBeLessThanOrEqual(500)
      expect(total(heights.slice(from, to + 2))).toBeGreaterThan(500)
      expect(go('PageUp', to)).toBe(from)
    }
    expect(go('PageDown', 1995)).toBe(1999)
    expect(go('PageUp', 4)).toBe(0)
  })

  it('moves by a page through the whole list, even when a row is taller than the view', () => {
    let at = 0
    for (let presses = 0; at < 1999; presses++) {
      expect(presses).toBeLessThan(250)
      at = go('PageDown', at)!
    }
    expect(go('PageDown', 700, 20)).toBe(701)
    expect(go('PageUp', 700, 20)).toBe(699)
  })

  it('mounts the row that a key goes to, together with the one it leaves', () => {
    const slots = indices(planRows(heights, { top: 0, height: 500 }, [5, go('End', 5)!]))
    expect(slots).toEqual(expect.arrayContaining([5, 1997, 1998, 1999]))
    expect(slots.length).toBeLessThan(40)
  })

  it('leaves the other keys, and a row that is not on the list, alone', () => {
    for (const key of ['Tab', 'Enter', ' ', 'ArrowLeft', 'a', 'toString']) expect(go(key, 5)).toBeNull()
    expect(go('ArrowDown', -1)).toBeNull()
    expect(rowForKey('Home', 0, [], 500)).toBeNull()
  })
})
