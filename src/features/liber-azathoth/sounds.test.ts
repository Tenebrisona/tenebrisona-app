import { describe, expect, it } from 'vitest'
import type { Asset } from '../../shared/types/investigation.types'
import { NO_FILTERS, describeLosses, filterSounds, listNames, sortByTitle } from './sounds'
import { NEW_ASSET } from '../../shared/testing/new-asset'

const sound = (id: number, title: string, change: Partial<Asset> = {}): Asset => ({
  ...NEW_ASSET,
  id, title, type: 'sfx', file_path: null, spotify_uri: null, volume: 1, start_ms: 0, end_ms: null, bpm: null, key: null, tags: [],
  missing_flag: 0, file_size: null, credit: null, ...change
})

const library = [
  sound(1, 'Órgão da capela', { type: 'music', tags: ['Horror'] }),
  sound(2, 'Porta rangendo', { tags: ['Casa', 'Mansão Corbitt'] }),
  sound(3, 'Grito', { tags: ['Horror'] }),
  sound(4, 'Telefonista', { type: 'voice' })
]
const find = (change: Partial<typeof NO_FILTERS>) => filterSounds(library, { ...NO_FILTERS, ...change }).map(({ id }) => id)

describe('filterSounds', () => {
  it('keeps everything without filters, or with only spaces', () => {
    expect(find({})).toEqual([1, 2, 3, 4])
    expect(find({ query: '  ' })).toEqual([1, 2, 3, 4])
  })

  it('ignores accents and case, in titles and tags', () => {
    expect(find({ query: 'ORGAO' })).toEqual([1])
    expect(find({ query: 'mansao' })).toEqual([2])
  })

  it('needs every word, each one in the title or in a tag', () => {
    expect(find({ query: 'casa porta' })).toEqual([2])
    expect(find({ query: 'porta grito' })).toEqual([])
  })

  it('combines the type, the tag and the text', () => {
    expect(find({ type: 'sfx' })).toEqual([2, 3])
    expect(find({ type: 'voice', query: 'grito' })).toEqual([])
    expect(find({ tag: 'horror', query: 'gri' })).toEqual([3])
  })

  it('does not match tags that the list does not show', () => {
    expect(find({ query: 'horror' })).toEqual([3])
    expect(find({ tag: 'Horror' })).toEqual([3])
  })
})

it('sorts by title the way a person reads it, without changing the list', () => {
  const list = [sound(1, 'Zumbido'), sound(2, 'água 10'), sound(3, 'Água 2'), sound(4, 'Bruma')]
  expect(sortByTitle(list).map(({ id }) => id)).toEqual([3, 2, 4, 1])
  expect(list[0].id).toBe(1)
})

it('shortens long lists of names', () => {
  expect(listNames(['a'])).toBe('a')
  expect(listNames(['a', 'b', 'c'])).toBe('a, b, c')
  expect(listNames(['a', 'b', 'c', 'd', 'e'])).toBe('a, b, c e mais 2')
})

it('says only what the sound really loses', () => {
  expect(describeLosses(library[3])).toEqual([])
  expect(describeLosses(library[0])).toEqual([])
  expect(describeLosses(sound(9, 'X', { volume: 0.6, end_ms: 5000, bpm: 90, key: 'Am', tags: ['Casa'] }))).toEqual([
    'o corte', 'o volume (60%)', 'o BPM', 'o tom', 'as tags (Casa)'
  ])
})
