import { describe, expect, it } from 'vitest'
import { planRows } from './row-window'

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
