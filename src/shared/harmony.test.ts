import { describe, expect, it } from 'vitest'
import { areCompatible, findCompatibleMusic, harmonyLabel, keyLabel, MUSICAL_KEYS, parseMusicalKey, relateKeys, tempoDistance } from './harmony'
import type { MusicalKey } from './harmony'
import type { Asset } from './types/investigation.types'
import { NEW_ASSET } from './testing/new-asset'

describe('keys', () => {
  it.each([
    ['C', 'C'], ['Am', 'Am'], ['A minor', 'Am'], ['Amin', 'Am'], ['F# maj', 'F#'], ['Gb', 'F#'], ['D#', 'Eb'], ['C#', 'Db'], ['Cb', 'B'], ['B#', 'C'], ['Dbm', 'C#m'],
    ['A♭ minor', 'G#m'], ['E flat major', 'Eb'], ['AM', 'A'], ['8A', 'Am'], ['8B', 'C'], ['08b', 'C'], ['9B', 'G'], ['1A', 'G#m'], ['12B', 'E'], ['5A', 'Cm']
  ])('reads %s as %s', (text, key) => expect(parseMusicalKey(text)).toBe(key))

  it.each(['', 'o', 'H', '13A', '0A', 'a', 'Amazing', 'C##', 'All', '8C'])('does not read "%s"', (text) => expect(parseMusicalKey(text)).toBeNull())

  it('has a different name for each of the 24', () => {
    expect(new Set(MUSICAL_KEYS.map(keyLabel)).size).toBe(24)
    expect(keyLabel('Am')).toBe('Lá menor')
    expect(keyLabel('Eb')).toBe('Mi bemol maior')
    expect(keyLabel('F#m')).toBe('Fá sustenido menor')
  })

  it.each<[MusicalKey, MusicalKey, ReturnType<typeof relateKeys>]>([
    ['C', 'C', 'same'],
    ['C', 'Am', 'relative'],
    ['Ebm', 'F#', 'relative'],
    ['C', 'G', 'fifth'],
    ['C', 'F', 'fifth'],
    ['Am', 'Em', 'fifth'],
    ['B', 'F#', 'fifth'],
    ['C', 'Cm', null],
    ['C', 'D', null],
    ['C', 'F#', null],
    ['C', 'Em', null],
    ['Am', 'F', null]
  ])('relates %s and %s, in both directions', (a, b, relation) => {
    expect(relateKeys(a, b)).toBe(relation)
    expect(relateKeys(b, a)).toBe(relation)
  })

  it('gives every key itself, one relative and two neighbours', () => {
    for (const key of MUSICAL_KEYS) {
      const relations = MUSICAL_KEYS.map((other) => relateKeys(key, other)).filter(Boolean).sort()
      expect(relations).toEqual(['fifth', 'fifth', 'relative', 'same'])
    }
  })
})

describe('tempo', () => {
  it('counts half and double as equal, but not a quarter', () => {
    expect(tempoDistance(80, 80)).toBe(0)
    expect(tempoDistance(80, 160)).toBeCloseTo(0)
    expect(tempoDistance(160, 80)).toBeCloseTo(0)
    expect(tempoDistance(100, 105)).toBeCloseTo(0.05)
    expect(tempoDistance(105, 100)).toBeCloseTo(0.05)
    expect(tempoDistance(40, 160)).toBeCloseTo(1)
  })
})

describe('compatibility', () => {
  it('needs both keys, and the tempo only when both have one', () => {
    expect(areCompatible({ key: 'C', bpm: 100 }, { key: 'Am', bpm: 104 })).toBe(true)
    expect(areCompatible({ key: 'C', bpm: 100 }, { key: 'Am', bpm: 52 })).toBe(true)
    expect(areCompatible({ key: 'C', bpm: 100 }, { key: 'Am', bpm: 120 })).toBe(false)
    expect(areCompatible({ key: 'C', bpm: 100 }, { key: 'Am', bpm: null })).toBe(true)
    expect(areCompatible({ key: 'C', bpm: 100 }, { key: 'D', bpm: 100 })).toBe(false)
    expect(areCompatible({ key: null, bpm: 100 }, { key: 'C', bpm: 100 })).toBe(false)
  })

  it('lists only other music, closest first', () => {
    const make = (id: number, key: MusicalKey | null, bpm: number | null, type: Asset['type'] = 'music'): Asset => ({
  ...NEW_ASSET,
      id, key, bpm, type, title: String(id), file_path: null, spotify_uri: null, volume: 1, start_ms: 0, end_ms: null, tags: [],
      missing_flag: 0, file_size: null, credit: null
    })
    const playing = make(1, 'Am', 90)
    const library = [
      playing, make(2, 'Em', 90), make(3, 'C', 90), make(4, 'Am', null), make(5, 'Am', 91),
      make(6, 'Am', 90, 'ambience'), make(7, null, 90), make(8, 'Am', 130)
    ]
    expect(findCompatibleMusic(playing, library).map(({ id }) => id)).toEqual([5, 4, 3, 2])
  })

  it('describes only what is known', () => {
    expect(harmonyLabel({ bpm: 92.5, key: 'Am' })).toBe('92,5 BPM, Lá menor')
    expect(harmonyLabel({ bpm: null, key: 'Am' })).toBe('Lá menor')
    expect(harmonyLabel({ bpm: null, key: null })).toBe('')
  })
})
