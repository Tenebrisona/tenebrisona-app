import { describe, expect, it } from 'vitest'
import { filterByTag, tagFilters } from './tag-filter'

const shot = { tags: ['Tiros'] }
const door = { tags: [] }

describe('tag filter', () => {
  it('is hidden when nothing is tagged', () => {
    expect(tagFilters([door])).toEqual([])
  })

  it('offers "Sem tag" only when tagged and untagged sounds coexist', () => {
    expect(tagFilters([shot]).map((f) => f.label)).toEqual(['Todas as tags', 'Tiros'])
    expect(tagFilters([shot, door]).map((f) => f.label)).toEqual(['Todas as tags', 'Tiros', 'Sem tag'])
  })

  it('filters by the selected button', () => {
    expect(filterByTag([shot, door], 'tag:tiros')).toEqual([shot])
    expect(filterByTag([shot, door], 'untagged')).toEqual([door])
    expect(filterByTag([shot, door], 'all')).toEqual([shot, door])
  })
})
