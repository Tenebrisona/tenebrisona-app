import { afterEach, describe, expect, it } from 'vitest'
import { setLocale } from '../../shared/i18n'
import type { Asset } from '../../shared/types/investigation.types'
import { NO_FILTERS, countPanelFilters, describeLosses, filterSounds, listNames, parseQuery, sortByTitle, sortSounds } from './sounds'
import type { FilterContext, SoundFilters } from './sounds'
import { NEW_ASSET } from '../../shared/testing/new-asset'

const sound = (id: number, title: string, change: Partial<Asset> = {}): Asset => ({
  ...NEW_ASSET, id, title, type: 'sfx', file_path: null, ...change
})

const library = [
  sound(1, 'Órgão da capela', { type: 'music', tags: ['Horror'], bpm: 90, key: 'Am', mood: 'ominous', artist: 'Erich Zann' }),
  sound(2, 'Porta rangendo', { tags: ['Casa', 'Mansão Corbitt'], favorite: 1, sfx_category: 'door' }),
  sound(3, 'Grito', { tags: ['Horror'], keeper_notes: 'Quando abrirem a porta', pan: 0.5 }),
  sound(4, 'Telefonista', { type: 'voice', character_name: 'Mabel', transcript_cue: 'Alô, Arkham', era: '1920s' }),
  sound(5, 'ship_bell-01', { original_filename: 'DoorCreak_old.wav', bpm: 120.4, key: 'Dm', missing_flag: 1, cover_file: 'a.jpg' })
]
const find = (change: Partial<SoundFilters>, context?: FilterContext) =>
  filterSounds(library, { ...NO_FILTERS, ...change }, context).map(({ id }) => id)
const search = (query: string) => find({ query })

afterEach(() => setLocale('pt-BR'))

describe('search', () => {
  it('keeps everything without filters, or with only spaces and signs', () => {
    expect(find({})).toEqual([1, 2, 3, 4, 5])
    expect(search('  ')).toEqual([1, 2, 3, 4, 5])
    expect(search(' - ')).toEqual([1, 2, 3, 4, 5])
  })

  it('ignores accents and case, in every type', () => {
    expect(search('ORGAO')).toEqual([1])
    expect(search('mansao')).toEqual([2])
    expect(search('horror')).toEqual([1, 3])
  })

  it('splits glued names, and still finds them whole', () => {
    expect(search('ship bell')).toEqual([5])
    expect(search('creak old')).toEqual([5])
    expect(search('doorcreak')).toEqual([5])
  })

  it('reads the notes, the card and the translated choices', () => {
    expect(search('zann')).toEqual([1])
    expect(search('mabel arkham')).toEqual([4])
    expect(search('abrirem')).toEqual([3])
    expect(search('agourenta')).toEqual([1])
    expect(search('1920')).toEqual([4])
    // As it is typed, but not from the middle of a number
    expect(search('192')).toEqual([4])
    expect(search('920')).toEqual([])
    setLocale('en-US')
    expect(search('ominous')).toEqual([1])
  })

  it('needs every word somewhere', () => {
    expect(search('casa porta')).toEqual([2])
    expect(search('porta grito')).toEqual([3])
    expect(search('porta zann')).toEqual([])
  })

  it('finds a word by the one of the other language, whole', () => {
    expect(search('door')).toEqual([2, 3, 5])
    expect(search('scream')).toEqual([3])
    expect(search('sino')).toEqual([5])
  })

  it('finds a tempo, a range and a key', () => {
    expect(search('120')).toEqual([5])
    expect(search('90 bpm')).toEqual([1])
    expect(search('85 - 95')).toEqual([1])
    expect(search('115-125')).toEqual([5])
    expect(search('Dm')).toEqual([5])
    expect(search('lá menor')).toEqual([1])
    expect(search('D minor')).toEqual([5])
  })

  it('reads keys with their accidentals, and leaves lone notes as words', () => {
    expect(parseQuery('fá sustenido menor')).toMatchObject([{ key: 'F#m' }])
    expect(parseQuery('Si bemol maior')).toMatchObject([{ key: 'Bb' }])
    expect(parseQuery('C#')).toMatchObject([{ key: 'Db' }])
    expect(parseQuery('lá si')).toEqual([{ text: 'la' }, { text: 'si' }])
  })
})

describe('filters', () => {
  it('combines the type, the tags and the text', () => {
    expect(find({ type: 'sfx' })).toEqual([2, 3, 5])
    expect(find({ type: 'voice', query: 'grito' })).toEqual([])
    expect(find({ tags: ['horror'] })).toEqual([1, 3])
    expect(find({ tags: ['casa', 'Mansão Corbitt'] })).toEqual([2])
    expect(find({ tags: ['casa', 'horror'] })).toEqual([])
  })

  it('narrows by what was curated', () => {
    expect(find({ favorites: true })).toEqual([2])
    expect(find({ missing: true })).toEqual([5])
    expect(find({ untagged: true })).toEqual([4, 5])
    expect(find({ uncovered: true })).toEqual([1, 2, 3, 4])
    expect(find({ tuned: true })).toEqual([3])
    expect(find({ era: '1920s' })).toEqual([4])
    expect(find({ category: 'door' })).toEqual([2])
  })

  it('takes the use and the collection from outside', () => {
    const context = { used: new Set([2, 3]), members: new Set([3, 4]) }
    expect(find({ usage: 'used' }, context)).toEqual([2, 3])
    expect(find({ usage: 'unused' }, context)).toEqual([1, 4, 5])
    expect(find({ usage: 'unused' })).toEqual([])
    expect(find({ collection: 7 }, context)).toEqual([3, 4])
  })

  it('counts the ones of the panel', () => {
    expect(countPanelFilters({ ...NO_FILTERS, query: 'x', collection: 1 })).toBe(0)
    expect(countPanelFilters({ ...NO_FILTERS, favorites: true, usage: 'used', era: 'pulp' })).toBe(3)
  })

  it('stays fast with 2000 sounds', () => {
    const many = Array.from({ length: 2000 }, (_, id) => sound(id, `Porta ${id} rangendo`, { tags: ['Casa'], keeper_notes: 'uma nota longa '.repeat(20) }))
    filterSounds(many, { ...NO_FILTERS, query: 'porta' })
    const start = performance.now()
    for (const query of ['p', 'po', 'por', 'port', 'porta']) filterSounds(many, { ...NO_FILTERS, query })
    expect(performance.now() - start).toBeLessThan(500)
  })
})

describe('order', () => {
  const list = sortByTitle([
    sound(1, 'Sino velho', { tags: ['Porta'], created_at: '2026-01-02 10:00:00', duration_ms: 500, bpm: 100 }),
    sound(2, 'A porta', { created_at: null, duration_ms: null }),
    sound(3, 'Porta', { created_at: '2026-01-03 10:00:00', duration_ms: 100, favorite: 1, bpm: 80 }),
    sound(4, 'Batida', { keeper_notes: 'na porta', created_at: '2026-01-03 10:00:00', duration_ms: 900 }),
    sound(5, 'Comporta', { created_at: null })
  ], 'pt-BR')
  const order = (sort: Parameters<typeof sortSounds>[1], query = '') => sortSounds(list, sort, query).map(({ id }) => id)

  it('puts the exact title first, then a word of it, a tag, and the rest', () => {
    expect(order('relevance', 'porta')).toEqual([3, 2, 1, 4, 5])
    expect(order('relevance')).toEqual(list.map(({ id }) => id))
  })

  it('leaves what is not known at the end', () => {
    expect(order('recent')).toEqual([4, 3, 1, 5, 2])
    expect(order('shortest')).toEqual([3, 1, 4, 2, 5])
    expect(order('longest')).toEqual([4, 1, 3, 2, 5])
    expect(order('bpm').slice(0, 2)).toEqual([3, 1])
    expect(order('favorites')[0]).toBe(3)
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
  expect(describeLosses(sound(8, 'X', { filter_hz: 200, cover_source: 'embedded' }))).toEqual([])
  expect(describeLosses(sound(9, 'X', { volume: 0.6, end_ms: 5000, bpm: 90, key: 'Am', tags: ['Casa'] }))).toEqual([
    'o corte', 'o volume (60%)', 'o BPM', 'o tom', 'as tags (Casa)'
  ])
  expect(describeLosses(sound(10, 'X', { fade_in_ms: 10, cover_source: 'upload', keeper_notes: 'n', era: 'pulp' }))).toEqual([
    'o ajuste de som', 'a capa que você escolheu', 'as notas', 'a ficha'
  ])
})
