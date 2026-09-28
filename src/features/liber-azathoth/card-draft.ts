import type { AssetMetadata, AssetMeasures } from '../../shared/asset-metadata'
import { METADATA_TEXTS } from '../../shared/asset-metadata'
import type { AssetSound } from '../../shared/asset-sound'
import { MIN_TRIM_MS, isValidIntro } from '../../shared/trim'
import type { Trim } from '../../shared/trim'
import type { Asset } from '../../shared/types/investigation.types'
import type { AssetUpdate } from '../../shared/types/ipc'
import { changedSound } from './editor'
import type { Cut } from './editor'

/** The card as it is typed. The introduction goes apart, with the cut. */
export type CardDraft = Omit<AssetMetadata, 'intro_end_ms'> & Pick<Asset, 'title'>

/** A volume levelled in the editor, with what was measured for it. */
export interface Levelled {
  volume: number
  measures: AssetMeasures
}

const CARD_KEYS = [
  'title', 'favorite', 'keeper_notes', 'era', 'intensity', 'artist', 'album', 'mythos_affinity', 'mood', 'instrumentation', 'time_signature',
  'space_kind', 'weather_time', 'layer_role', 'sfx_category', 'color_accent', 'character_name', 'transcript_cue', 'delivery_style',
  'linked_voice_preset_id'
] as const satisfies readonly (keyof CardDraft)[]

const TEXT_KEYS = Object.keys(METADATA_TEXTS) as (keyof typeof METADATA_TEXTS)[]

export function cardOf(asset: CardDraft): CardDraft {
  return Object.fromEntries(CARD_KEYS.map((key) => [key, asset[key]])) as unknown as CardDraft
}

/** The draft as it is saved: texts without the spaces around them, and an empty one as null. */
function saved(draft: CardDraft): CardDraft {
  const next = { ...draft, title: draft.title.trim(), keeper_notes: draft.keeper_notes.trim() }
  for (const key of TEXT_KEYS) next[key] = draft[key]?.trim() || null
  return next
}

export function changedCard(asset: CardDraft, draft: CardDraft): Partial<CardDraft> {
  const next = saved(draft)
  return Object.fromEntries(CARD_KEYS.filter((key) => next[key] !== asset[key]).map((key) => [key, next[key]]))
}

/** Null when the cut no longer has room for the introduction. */
export function keptIntro(trim: Trim, intro: number | null): number | null {
  return intro !== null && isValidIntro(trim, intro) ? intro : null
}

/** Where an introduction can end inside this cut. Null when the cut is too short for one. */
export function introRange({ start, end }: Cut): { min: number; max: number } | null {
  const range = { min: start + 1, max: end - MIN_TRIM_MS }
  return range.min <= range.max ? range : null
}

export function clampIntro(cut: Cut, value: number): number | null {
  const range = introRange(cut)
  return range && Math.round(Math.min(range.max, Math.max(range.min, value)))
}

export interface AssetDraft {
  card: CardDraft
  trim: Trim
  sound: AssetSound
  type: Asset['type']
  tags: string[]
  bpm: Asset['bpm']
  key: Asset['key']
  /** Already checked against the cut. */
  intro: number | null
  levelled: Levelled | null
}

/** Only what is not as it was. The two cut points travel together. */
export function buildUpdate(asset: Asset, draft: AssetDraft): AssetUpdate {
  const { trim, sound, type, tags, bpm, key, intro, levelled } = draft
  const cutChanged = trim.start_ms !== asset.start_ms || trim.end_ms !== asset.end_ms
  const rest: Omit<AssetUpdate, 'start_ms' | 'end_ms'> = { ...changedSound(asset, sound), ...changedCard(asset, draft.card) }
  if (JSON.stringify(tags) !== JSON.stringify(asset.tags)) rest.tags = tags
  if (bpm !== asset.bpm) rest.bpm = bpm
  if (key !== asset.key) rest.key = key
  if (type !== asset.type) rest.type = type
  if (intro !== asset.intro_end_ms) rest.intro_end_ms = intro
  if (levelled) {
    if (levelled.volume !== asset.volume) rest.volume = levelled.volume
    // With a new cut they must come along, or the database forgets the old ones and keeps nothing
    Object.assign(rest, levelled.measures)
  }
  return cutChanged ? { ...rest, ...trim } : rest
}
