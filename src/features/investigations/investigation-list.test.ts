import { describe, expect, it } from 'vitest'
import type { Investigation } from '../../shared/types/investigation.types'
import { filterInvestigations, type ListFilters } from './investigation-list'

const make = (id: number, title: string, data: Partial<Investigation> = {}): Investigation => ({
  id, title, type: 'campaign', created_at: '2026-12-23 00:54:05', archived: 0, notes: '', era: null,
  default_collection_id: null, soundboard_scope: 'all', live_voice_enabled: 1, last_opened_at: null,
  chase_style: 'foot', chase_music_mode: 'keep', chase_playlist_id: null, chase_music_asset_id: null, ...data
})
const LIST = [
  make(1, 'Máscaras de Nyarlathotep', { created_at: '2026-12-20 10:00:00' }),
  make(2, 'A Assombração', { type: 'oneshot', last_opened_at: '2026-12-24 20:00:00' }),
  make(3, 'água negra', { type: 'oneshot' }),
  make(4, 'Arkham', { archived: 1 })
]
const ids = (filters: Partial<ListFilters>) =>
  filterInvestigations(LIST, { query: '', type: 'all', archived: false, sort: 'newest', ...filters }).map((i) => i.id)

describe('filterInvestigations', () => {
  it('separates active from archived', () => {
    expect(ids({})).toEqual([3, 2, 1])
    expect(ids({ archived: true })).toEqual([4])
  })

  it('ignores case, accents and outer spaces in the search', () => {
    expect(ids({ query: ' MASCARAS ' })).toEqual([1])
    expect(ids({ query: 'inexistente' })).toEqual([])
  })

  it('combines type and search', () => {
    expect(ids({ type: 'oneshot', query: 'a' })).toEqual([3, 2])
    expect(ids({ type: 'campaign', query: 'agua' })).toEqual([])
  })

  it('sorts by age, by title and by the last one opened', () => {
    expect(ids({ sort: 'oldest' })).toEqual([1, 2, 3])
    expect(ids({ sort: 'title' })).toEqual([2, 3, 1])
    expect(ids({ sort: 'opened' })).toEqual([2, 3, 1])
  })
})
