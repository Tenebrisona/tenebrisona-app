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
const TEMPO_TOLERANCE = 0.06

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
