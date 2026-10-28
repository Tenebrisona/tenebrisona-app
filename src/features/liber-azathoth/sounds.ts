import { DEFAULT_ASSET_METADATA } from '../../shared/asset-metadata'
import type { Era, MythosAffinity, SfxCategory } from '../../shared/asset-metadata'
import { DEFAULT_ASSET_SOUND } from '../../shared/asset-sound'
import { getLocale, t } from '../../shared/i18n'
import type { Locale } from '../../shared/i18n'
import { MUSICAL_KEYS } from '../../shared/harmony'
import type { MusicalKey } from '../../shared/harmony'
import { SOUND_TERMS } from '../../shared/sound-dictionary'
import { hasTag } from '../../shared/tags'
import { isTrimmed } from '../../shared/trim'
import type { Trim } from '../../shared/trim'
import { parseSqliteDate } from '../../shared/sqlite-date'
import type { Asset, AssetType } from '../../shared/types/investigation.types'
import { formatTime } from './editor'

/** In the order of the screens. */
export const ASSET_TYPES: readonly AssetType[] = ['music', 'ambience', 'sfx', 'voice']

export const typeLabel = (type: AssetType): string => t(`library.type.${type}`)

export interface SoundFilters {
  query: string
  type: AssetType | 'all'
  /** A sound needs all of them. */
  tags: readonly string[]
  favorites: boolean
  missing: boolean
  untagged: boolean
  uncovered: boolean
  tuned: boolean
  usage: 'all' | 'used' | 'unused'
  era: Era | null
  category: SfxCategory | null
  affinity: MythosAffinity | null
  collection: number | null
}

export const NO_FILTERS: SoundFilters = {
  query: '', type: 'all', tags: [], favorites: false, missing: false, untagged: false, uncovered: false, tuned: false,
  usage: 'all', era: null, category: null, affinity: null, collection: null
}

/** What the filters need that the sound itself does not say. */
export interface FilterContext {
  /** The sounds that something uses. */
  used?: ReadonlySet<number>
  /** The sounds of the chosen collection. */
  members?: ReadonlySet<number>
}

const PANEL_FLAGS = ['favorites', 'missing', 'untagged', 'uncovered', 'tuned'] as const
const PANEL_CHOICES = ['era', 'category', 'affinity'] as const

/** How many filters of the panel are on. */
export function countPanelFilters(filters: SoundFilters): number {
  return PANEL_FLAGS.filter((key) => filters[key]).length + PANEL_CHOICES.filter((key) => filters[key] !== null).length +
    (filters.usage === 'all' ? 0 : 1)
}

export const isFiltering = (filters: SoundFilters): boolean =>
  countPanelFilters(filters) > 0 || filters.query !== '' || filters.type !== 'all' || filters.tags.length > 0 || filters.collection !== null

/** One-shots, which are decoded into memory. The others play in a loop. */
export function isEffect(type: AssetType): boolean {
  return type === 'sfx' || type === 'voice'
}

export function hasSoundShaping(asset: Asset): boolean {
  return (Object.keys(DEFAULT_ASSET_SOUND) as (keyof typeof DEFAULT_ASSET_SOUND)[])
    // The frequency of a filter that is off changes nothing
    .some((key) => key !== 'filter_hz' && asset[key] !== DEFAULT_ASSET_SOUND[key])
}

// ---------------------------------------------------------------- search

/** Lets "orgao" find "Órgão", and "door creak" find "door_creak" and "DoorCreak". */
export function fold(text: string, isSplitting = true): string {
  const split = isSplitting ? text.replace(/(\p{Ll})(\p{Lu})/gu, '$1 $2') : text
  return split.normalize('NFD').replace(/\p{Diacritic}/gu, '').toLowerCase().replace(/[^\p{L}\p{N}#]+/gu, ' ').trim()
}

/** Both ways of reading a name that glues its words. */
function foldBoth(text: string): string {
  const split = fold(text)
  const whole = fold(text, false)
  return split === whole ? split : `${split} | ${whole}`
}

const SYNONYMS = new Map<string, Set<string>>()
for (const [pt, en] of SOUND_TERMS) {
  for (const [from, to] of [[fold(pt), fold(en)], [fold(en), fold(pt)]]) {
    if (from !== to) SYNONYMS.set(from, (SYNONYMS.get(from) ?? new Set()).add(to))
  }
}
const PHRASES = [...SYNONYMS.keys()].filter((term) => term.includes(' '))

interface Indexed {
  locale: Locale
  title: string
  /** Tags and character. */
  names: string
  /** Every field, padded, to find whole words. */
  all: string
}

/** A sound is a new object after each change, so it is read once, however many times it is searched. */
const index = new WeakMap<Asset, Indexed>()

function indexOf(asset: Asset): Indexed {
  const locale = getLocale()
  const known = index.get(asset)
  if (known?.locale === locale) return known
  const title = foldBoth(asset.title)
  const names = foldBoth([...asset.tags, asset.character_name ?? ''].join(' | '))
  const rest = [
    asset.keeper_notes, asset.original_filename?.replace(/\.[^.]+$/, ''), asset.artist, asset.album, asset.transcript_cue,
    asset.era && t(`grimoire.era.${asset.era}`),
    asset.mood && t(`grimoire.mood.${asset.mood}`),
    asset.sfx_category && t(`grimoire.sfx.${asset.sfx_category}`),
    asset.space_kind && t(`grimoire.space.${asset.space_kind}`)
  ]
  // The bar keeps a phrase from matching across two fields
  const made = { locale, title, names, all: ` ${title} | ${names} | ${foldBoth(rest.filter(Boolean).join(' . '))} ` }
  index.set(asset, made)
  return made
}

const hasWord = (text: string, word: string) => ` ${text} `.includes(` ${word} `) || ` ${text} `.includes(` ${word}s `)

const hasStart = (text: string, start: string) => ` ${text}`.includes(` ${start}`)

interface Term {
  /** Empty when only the tempo or the key can answer. */
  text: string
  /** A key matches only a whole word. */
  isWhole?: boolean
  /** A number matches from the start of a word, as it is typed: "19" finds "1920", but "20" does not. */
  isStart?: boolean
  bpm?: [number, number]
  key?: MusicalKey
}

const NOTES: Record<string, number> = { do: 0, re: 2, mi: 4, fa: 5, sol: 7, la: 9, si: 11, c: 0, d: 2, e: 4, f: 5, g: 7, a: 9, b: 11 }
const ACCIDENTALS: Record<string, number> = { sustenido: 1, sharp: 1, '#': 1, bemol: -1, flat: -1, b: -1 }
const MODES: Record<string, boolean> = { menor: true, minor: true, maior: false, major: false }

const keyFor = (note: number, shift: number, isMinor: boolean): MusicalKey => MUSICAL_KEYS[((note + shift + 12) % 12) + (isMinor ? 12 : 0)]

/** The words of a query, with "115-125", "Dm" and "Lá menor" read as what they mean. */
export function parseQuery(query: string): Term[] {
  const words = query.replace(/(\d)\s*[-–]\s*(\d)/g, '$1-$2').split(/\s+/).filter(Boolean)
  const plain = words.map((word) => fold(word, false))
  const terms: Term[] = []
  for (let i = 0; i < words.length; i++) {
    const range = /^(\d{2,3})-(\d{2,3})(?:bpm)?$/i.exec(words[i])
    if (range) {
      const [low, high] = [Number(range[1]), Number(range[2])].sort((a, b) => a - b)
      terms.push({ text: '', bpm: [low, high] })
      continue
    }
    const tempo = /^(\d{2,3}(?:[.,]\d+)?)(?:bpm)?$/i.exec(words[i])
    if (tempo) {
      const value = Number(tempo[1].replace(',', '.'))
      terms.push({ text: plain[i], isStart: true, bpm: [value, value] })
      continue
    }
    if (plain[i] === 'bpm' && terms.at(-1)?.bpm) continue

    // "Lá menor", "fa sustenido menor", "B flat major"
    const note = /^(do|re|mi|fa|sol|la|si|[a-g])(#|b)?$/.exec(plain[i])
    if (note) {
      const named = plain[i + 1] in ACCIDENTALS && plain[i + 1] !== 'b' ? plain[i + 1] : undefined
      const mode = plain[i + (named ? 2 : 1)]
      if (mode in MODES) {
        const last = i + (named ? 2 : 1)
        const shift = ACCIDENTALS[named ?? note[2]] ?? 0
        terms.push({ text: plain.slice(i, last + 1).join(' '), isWhole: true, key: keyFor(NOTES[note[1]], shift, MODES[mode]) })
        i = last
        continue
      }
    }
    // "Dm", "C#", "Bb". A lone letter is only a letter
    const short = /^([a-g])(?:([#b])(m)?|(m))$/i.exec(words[i])
    if (short) {
      terms.push({ text: plain[i], isWhole: true, key: keyFor(NOTES[short[1].toLowerCase()], ACCIDENTALS[short[2]?.toLowerCase()] ?? 0, Boolean(short[3] ?? short[4])) })
      continue
    }
    for (const part of fold(words[i]).split(' ')) if (part) terms.push({ text: part })
  }
  return terms
}

/** How well a word is found: 0 when it is not. */
function scoreTerm(asset: Asset, { title, names, all }: Indexed, { text, isWhole, isStart, bpm, key }: Term): number {
  if (text !== '') {
    const isIn = (field: string) => (isWhole ? hasWord(field, text) : isStart ? hasStart(field, text) : field.includes(text))
    if (isWhole ? hasWord(title, text) : hasStart(title, text)) return 3
    if (isIn(names)) return 2
    if (isIn(all)) return 1
  }
  // Half a beat of room, since the screen rounds
  if (bpm && asset.bpm !== null && asset.bpm >= bpm[0] - 0.5 && asset.bpm < bpm[1] + 0.5) return 1
  if (key && asset.key === key) return 1
  return [...(SYNONYMS.get(text) ?? [])].some((synonym) => hasWord(all, synonym)) ? 1 : 0
}

/** The words that a translated phrase of the query answers for, such as "caixa de música" for "music box". */
function coveredByPhrases(query: string, all: string): Set<string> {
  const covered = new Set<string>()
  for (const phrase of PHRASES) {
    if (hasWord(query, phrase) && [...SYNONYMS.get(phrase)!].some((synonym) => hasWord(all, synonym))) {
      for (const word of phrase.split(' ')) covered.add(word)
    }
  }
  return covered
}

/** 0 when some word of the query is nowhere. More is closer: the exact title, then a word of it, then a tag, then the rest. */
function searchScorer(query: string): ((asset: Asset) => number) | null {
  const terms = parseQuery(query)
  if (terms.length === 0) return null
  const whole = fold(query)
  return (asset) => {
    const indexed = indexOf(asset)
    const covered = coveredByPhrases(whole, indexed.all)
    let worst = 3
    for (const term of terms) {
      const score = scoreTerm(asset, indexed, term) || (covered.has(term.text) ? 1 : 0)
      if (score === 0) return 0
      worst = Math.min(worst, score)
    }
    return fold(asset.title) === whole || fold(asset.title, false) === whole ? 4 : worst
  }
}

export function filterSounds(assets: readonly Asset[], filters: SoundFilters, { used, members }: FilterContext = {}): Asset[] {
  const { query, type, tags, usage, era, category, affinity, collection } = filters
  const score = searchScorer(query)
  return assets.filter((asset) =>
    (type === 'all' || asset.type === type) &&
    (!filters.favorites || asset.favorite === 1) &&
    (!filters.missing || asset.missing_flag === 1) &&
    (!filters.untagged || asset.tags.length === 0) &&
    (!filters.uncovered || asset.cover_file === null) &&
    (!filters.tuned || hasSoundShaping(asset)) &&
    // Until the answer arrives, nothing is known to be out of use
    (usage === 'all' || (used !== undefined && used.has(asset.id) === (usage === 'used'))) &&
    (era === null || asset.era === era) &&
    (category === null || asset.sfx_category === category) &&
    (affinity === null || asset.mythos_affinity === affinity) &&
    (collection === null || members === undefined || members.has(asset.id)) &&
    tags.every((tag) => hasTag(asset, tag)) &&
    (score === null || score(asset) > 0))
}

// ---------------------------------------------------------------- order

export const SORTS = ['relevance', 'recent', 'shortest', 'longest', 'bpm', 'favorites'] as const
export type SoundSort = (typeof SORTS)[number]

export function sortByTitle(assets: readonly Asset[], locale: Locale = getLocale()): Asset[] {
  const collator = new Intl.Collator(locale, { numeric: true, sensitivity: 'base' })
  return [...assets].sort((a, b) => collator.compare(a.title, b.title) || a.id - b.id)
}

/** The ones without the value go last, whatever the direction. */
const byValue = (value: (asset: Asset) => number | null, direction: 1 | -1) => (a: Asset, b: Asset): number => {
  const [first, second] = [value(a), value(b)]
  if (first === null || second === null) return Number(first === null) - Number(second === null)
  return (first - second) * direction
}

const addedAt = ({ created_at }: Asset) => (created_at === null ? null : parseSqliteDate(created_at).getTime())
const recent = byValue(addedAt, -1)

/** Takes a list that is already in the order of the titles, which breaks the ties. */
export function sortSounds(byTitle: Asset[], sort: SoundSort, query: string): Asset[] {
  if (sort === 'relevance') {
    const score = searchScorer(query)
    if (!score) return byTitle
    const scores = new Map(byTitle.map((asset) => [asset, score(asset)]))
    return [...byTitle].sort((a, b) => scores.get(b)! - scores.get(a)!)
  }
  const compare: Record<Exclude<SoundSort, 'relevance'>, (a: Asset, b: Asset) => number> = {
    recent: (a, b) => recent(a, b) || b.id - a.id,
    shortest: byValue((asset) => asset.duration_ms, 1),
    longest: byValue((asset) => asset.duration_ms, -1),
    bpm: byValue((asset) => asset.bpm, 1),
    favorites: (a, b) => b.favorite - a.favorite
  }
  return [...byTitle].sort(compare[sort])
}

// ---------------------------------------------------------------- texts

export function countSounds(count: number): string {
  // Without grouping: "2000 sons", not "2.000 sons"
  return t(count === 1 ? 'library.sounds_one' : 'library.sounds_other', { count })
}

/** "a, b, c e mais 4", so that a large import does not fill the screen. */
export function listNames(names: readonly string[], shown = 3): string {
  const rest = names.length - shown
  const list = names.slice(0, shown).join(', ')
  return rest > 0 ? t('library.andMore', { names: list, count: rest }) : list
}

export function cutLabel({ start_ms, end_ms }: Trim): string {
  const time = (ms: number) => formatTime(ms, { compact: true })
  return end_ms === null
    ? t('library.cutToEnd', { start: time(start_ms) })
    : t('library.cutRange', { start: time(start_ms), end: time(end_ms) })
}

/** The notes and the favorite are told apart. */
const hasCard = (asset: Asset) => (Object.keys(DEFAULT_ASSET_METADATA) as (keyof typeof DEFAULT_ASSET_METADATA)[])
  .some((key) => key !== 'keeper_notes' && asset[key] !== DEFAULT_ASSET_METADATA[key])

/** What the Keeper set on this sound and cannot get back after removing it. */
export function describeLosses(asset: Asset): string[] {
  const { tags } = asset
  return [
    isTrimmed(asset) && t('library.lossCut'),
    asset.volume !== 1 && t('library.lossVolume', { percent: Math.round(asset.volume * 100) }),
    hasSoundShaping(asset) && t('library.row.lossSound'),
    (asset.cover_source === 'upload' || asset.cover_source === 'web') && t('library.row.lossCover'),
    asset.bpm !== null && t('library.lossBpm'),
    asset.key !== null && t('library.lossKey'),
    tags.length > 0 && t('library.lossTags', { tags: tags.join(', ') }),
    asset.keeper_notes !== '' && t('library.row.lossNotes'),
    hasCard(asset) && t('library.row.lossCard')
  ].filter((loss) => loss !== false)
}
