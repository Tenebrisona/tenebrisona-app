import { formatNumber, t } from './i18n/index.js'
import type { Asset } from './types/investigation.types.js'

/** The 24 keys, as they are saved: 12 major and then 12 minor, both from C upwards in semitones. */
export const MUSICAL_KEYS = [
  'C', 'Db', 'D', 'Eb', 'E', 'F', 'F#', 'G', 'Ab', 'A', 'Bb', 'B',
  'Cm', 'C#m', 'Dm', 'Ebm', 'Em', 'Fm', 'F#m', 'Gm', 'G#m', 'Am', 'Bbm', 'Bm'
] as const
export type MusicalKey = (typeof MUSICAL_KEYS)[number]

export const MIN_BPM = 20
export const MAX_BPM = 300

/** About one semitone of speed: a crossfade hides a difference up to this. */
export const TEMPO_TOLERANCE = 0.06

const NOTE_SEMITONES: Readonly<Record<string, number>> = { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 }

/** The ways that other programs write a key: "Am", "A minor", "Db", "C# min", or "8A" of the wheel of Camelot. Null for anything else. */
export function parseMusicalKey(text: string): MusicalKey | null {
  const keyAt = (semitones: number, isMinor: boolean) => MUSICAL_KEYS[(((semitones % 12) + 12) % 12) + (isMinor ? 12 : 0)]
  const camelot = /^(0?[1-9]|1[0-2])([AB])$/i.exec(text.trim())
  if (camelot) {
    // Each hour is a fifth, and 8 has C and its relative
    const isMinor = camelot[2].toUpperCase() === 'A'
    return keyAt((Number(camelot[1]) - 8) * 7 + (isMinor ? 9 : 0), isMinor)
  }
  const [, note, accidental, mode] = /^([A-G])\s*(#|♯|b|♭|sharp|flat)?\s*(m|M|[Mm]in(?:or)?|MIN(?:OR)?|[Mm]aj(?:or)?|MAJ(?:OR)?)?$/.exec(text.trim()) ?? []
  if (!note) return null
  const shift = !accidental ? 0 : /^(?:#|♯|sharp)$/.test(accidental) ? 1 : -1
  return keyAt(NOTE_SEMITONES[note] + shift, mode === 'm' || /^min/i.test(mode ?? ''))
}

/** "Lá menor", "Mi bemol maior". */
export function keyLabel(key: MusicalKey): string {
  const letter = t(`library.note.${key[0] as 'A' | 'B' | 'C' | 'D' | 'E' | 'F' | 'G'}`)
  const note = key.includes('#') ? t('library.sharp', { note: letter }) : key.includes('b') ? t('library.flat', { note: letter }) : letter
  return key.endsWith('m') ? t('library.minor', { note }) : t('library.major', { note })
}

/** "92,5 BPM, Lá menor", with only what is known. Empty when nothing is. */
export function harmonyLabel({ bpm, key }: Pick<Asset, 'bpm' | 'key'>): string {
  return [bpm !== null && `${formatNumber(bpm)} BPM`, key && keyLabel(key)].filter(Boolean).join(', ')
}

export type KeyRelation = 'same' | 'relative' | 'fifth'

/** Null when the two keys clash. A fifth joins neighbours in the circle of fifths. */
export function relateKeys(a: MusicalKey, b: MusicalKey): KeyRelation | null {
  if (a === b) return 'same'
  const [first, second] = [MUSICAL_KEYS.indexOf(a), MUSICAL_KEYS.indexOf(b)]
  const [isMinor, isOtherMinor] = [first >= 12, second >= 12]
  const interval = (second - first + 24) % 12
  if (isMinor === isOtherMinor) return interval === 5 || interval === 7 ? 'fifth' : null
  return interval === (isMinor ? 3 : 9) ? 'relative' : null
}

/** How far apart two tempos are, as a fraction, counting half and double as equal. */
export function tempoDistance(a: number, b: number): number {
  const octaves = Math.log2(b / a)
  const nearest = Math.max(-1, Math.min(1, Math.round(octaves)))
  return 2 ** Math.abs(octaves - nearest) - 1
}

type Harmony = Pick<Asset, 'bpm' | 'key'>

/** The tempo and the key that are heard, once the pitch of the sound changed those of the file. */
export function heardHarmony({ bpm, key, pitch_semitones }: Harmony & Pick<Asset, 'pitch_semitones'>): Harmony {
  if (pitch_semitones === 0) return { bpm, key }
  return { bpm: bpm === null ? null : bpm * 2 ** (pitch_semitones / 12), key: key && transpose(key, Math.round(pitch_semitones)) }
}

function transpose(key: MusicalKey, semitones: number): MusicalKey {
  const index = MUSICAL_KEYS.indexOf(key)
  const first = index >= 12 ? 12 : 0
  return MUSICAL_KEYS[first + ((((index - first + semitones) % 12) + 12) % 12)]
}

/**
 * Whether two sounds can overlap without clashing. Both need a key. The tempo
 * only counts when both have one: a sound without pulse fits any speed.
 */
export function areCompatible(a: Harmony, b: Harmony): boolean {
  if (!a.key || !b.key || !relateKeys(a.key, b.key)) return false
  return a.bpm === null || b.bpm === null || tempoDistance(a.bpm, b.bpm) <= TEMPO_TOLERANCE
}

const RELATION_ORDER: KeyRelation[] = ['same', 'relative', 'fifth']

/** The other music that fits with this one, closest first. */
export function findCompatibleMusic(asset: Asset, library: readonly Asset[]): Asset[] {
  const rank = (other: Asset) => RELATION_ORDER.indexOf(relateKeys(asset.key!, other.key!)!)
  const distance = (other: Asset) =>
    asset.bpm === null || other.bpm === null ? TEMPO_TOLERANCE : tempoDistance(asset.bpm, other.bpm)
  return library
    .filter((other) => other.id !== asset.id && other.type === 'music' && areCompatible(asset, other))
    .sort((a, b) => rank(a) - rank(b) || distance(a) - distance(b))
}

type Sortable = Harmony & Pick<Asset, 'type' | 'pitch_semitones' | 'mythos_affinity'>

const RELATION_COST: Readonly<Record<KeyRelation, number>> = { same: 0, relative: 1, fifth: 2 }
const UNKNOWN_KEY_COST = 4
const CLASH_COST = 8
/** A tempo never weighs as much as a clash of keys. */
const MAX_TEMPO_COST = 3
/** The refuge and the first level open the night. A music without a level fits anywhere. */
const STAGES = { refuge: 0, level1: 0, level2: 1, level3: 2 } as const

function changeCost(a: Harmony, b: Harmony): number {
  const relation = a.key && b.key ? relateKeys(a.key, b.key) : undefined
  const key = relation === undefined ? UNKNOWN_KEY_COST : relation === null ? CLASH_COST : RELATION_COST[relation]
  return key + (a.bpm === null || b.bpm === null ? 0 : Math.min(MAX_TEMPO_COST, tempoDistance(a.bpm, b.bpm) * 10))
}

/**
 * The tracks in the order with the fewest clashes: each music is followed by the closest one that is left, and
 * the levels of the Mythos only go up. What is not a music keeps its place. The same list always gives the
 * same order, and a tie keeps the one that the Keeper chose.
 */
export function sortPlaylistHarmonically<T extends { asset: Sortable }>(tracks: readonly T[]): T[] {
  const music = tracks.filter(({ asset }) => asset.type === 'music')
  const heard = music.map(({ asset }) => heardHarmony(asset))
  const stages = music.map(({ asset }) => asset.mythos_affinity && STAGES[asset.mythos_affinity])
  const costs = heard.map((a) => heard.map((b) => changeCost(a, b)))

  const follow = (first: number) => {
    const left = new Set(music.keys())
    left.delete(first)
    const order = [first]
    let total = 0
    while (left.size > 0) {
      const stage = lowestStage(left, stages)
      let next = -1
      for (const index of left) {
        if ((stages[index] ?? stage) > stage) continue
        if (next < 0 || costs[order.at(-1)!][index] < costs[order.at(-1)!][next]) next = index
      }
      total += costs[order.at(-1)!][next]
      left.delete(next)
      order.push(next)
    }
    return { order, total }
  }

  const start = lowestStage(music.keys(), stages)
  const ways = [...music.keys()].filter((index) => (stages[index] ?? start) === start).map(follow)
  const best = ways.reduce<{ order: number[]; total: number } | null>((a, b) => (a && a.total <= b.total ? a : b), null)
  const sorted = (best?.order ?? []).values()
  return tracks.map((track) => (track.asset.type === 'music' ? music[sorted.next().value!] : track))
}

/** Of those that have one. With none, 0. */
function lowestStage(indexes: Iterable<number>, stages: readonly (number | null)[]): number {
  let lowest = Infinity
  for (const index of indexes) lowest = Math.min(lowest, stages[index] ?? Infinity)
  return lowest === Infinity ? 0 : lowest
}
