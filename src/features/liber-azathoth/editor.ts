import { ASSET_SOUND_RANGES, DEFAULT_ASSET_SOUND } from '../../shared/asset-sound'
import type { AssetFilterType, AssetSound } from '../../shared/asset-sound'
import { MAX_BPM, MIN_BPM } from '../../shared/harmony'
import { formatNumber, t } from '../../shared/i18n'
import { MAX_TAGS, TAG_MAX_LENGTH, hasTag, normalizeTags } from '../../shared/tags'
import { MIN_TRIM_MS } from '../../shared/trim'
import type { Trim } from '../../shared/trim'

/** Cut being edited, in milliseconds. Unlike a stored trim, the end is always a number. */
export interface Cut {
  start: number
  end: number
}

export type CutSide = keyof Cut

/** "m:ss,mmm" ("m:ss.mmm" in English), or "h:mm:ss,mmm" from one hour. `compact` drops trailing zeros, keeping one decimal. */
export function formatTime(ms: number, { compact = false } = {}): string {
  const total = Math.max(0, Math.round(ms))
  const hours = Math.floor(total / 3_600_000)
  const minutes = Math.floor(total / 60_000) % 60
  const seconds = String(Math.floor(total / 1000) % 60).padStart(2, '0')
  let fraction = String(total % 1000).padStart(3, '0')
  if (compact) fraction = fraction.replace(/(?<=.)0+$/, '')
  const clock = hours > 0 ? `${hours}:${String(minutes).padStart(2, '0')}` : String(minutes)
  // The decimal mark of the language
  return `${clock}:${seconds}${formatNumber(0.5).charAt(1)}${fraction}`
}

/** Reads "h:mm:ss", "m:ss" or plain seconds, with "," or "." before the fraction. */
export function parseTime(text: string): number | null {
  const match = /^(?:(?:(\d+):)?(\d+):)?(\d+)(?:[.,](\d{1,3}))?$/.exec(text.trim())
  if (!match) return null
  const [, hours, minutes, seconds, fraction = ''] = match
  if (minutes !== undefined && Number(seconds) >= 60) return null
  if (hours !== undefined && Number(minutes) >= 60) return null
  const whole = Number(hours ?? 0) * 3600 + Number(minutes ?? 0) * 60 + Number(seconds)
  return whole * 1000 + Number(fraction.padEnd(3, '0'))
}

/** Null for an empty text, which clears the tempo; undefined when it is not a tempo. */
export function parseBpm(text: string): number | null | undefined {
  if (text.trim() === '') return null
  if (!/^\d{1,3}(?:[.,]\d{1,2})?$/.test(text.trim())) return undefined
  const bpm = Number(text.trim().replace(',', '.'))
  return bpm >= MIN_BPM && bpm <= MAX_BPM ? bpm : undefined
}

/** The tempo in `text` times `factor`, written the same way; null when there is none or it leaves the valid range. */
export function scaleBpm(text: string, factor: number): string | null {
  const scaled = (parseBpm(text) ?? NaN) * factor
  return scaled >= MIN_BPM && scaled <= MAX_BPM ? formatNumber(scaled, { maximumFractionDigits: 2 }) : null
}

/** The stored cut inside a file of this length; the whole file if too little would be left. */
export function toCut({ start_ms, end_ms }: Trim, duration: number): Cut {
  const end = Math.min(end_ms ?? duration, duration)
  const start = Math.max(0, start_ms)
  return end - start >= MIN_TRIM_MS ? { start, end } : { start: 0, end: duration }
}

export function toTrim({ start, end }: Cut, duration: number): Trim {
  return { start_ms: start, end_ms: end >= duration ? null : end }
}

/** The values one handle can take without crossing the other. */
export function cutRange(cut: Cut, side: CutSide, duration: number): { min: number; max: number } {
  return side === 'start'
    ? { min: 0, max: Math.max(0, cut.end - MIN_TRIM_MS) }
    : { min: Math.min(duration, cut.start + MIN_TRIM_MS), max: duration }
}

export function moveHandle(cut: Cut, side: CutSide, value: number, duration: number): Cut {
  const { min, max } = cutRange(cut, side, duration)
  return { ...cut, [side]: Math.round(Math.min(max, Math.max(min, value))) }
}

const SOUND_KEYS = Object.keys(DEFAULT_ASSET_SOUND) as (keyof AssetSound)[]

/** Only the part of an asset, or of a draft, that says how it sounds. */
export function soundOf(asset: AssetSound): AssetSound {
  return Object.fromEntries(SOUND_KEYS.map((key) => [key, asset[key]])) as unknown as AssetSound
}

/** What to save: the settings that are not the ones in `saved`. */
export function changedSound(saved: AssetSound, draft: AssetSound): Partial<AssetSound> {
  return Object.fromEntries(SOUND_KEYS.filter((key) => draft[key] !== saved[key]).map((key) => [key, draft[key]]))
}

export const isOriginalSound = (sound: AssetSound) => Object.keys(changedSound(DEFAULT_ASSET_SOUND, sound)).length === 0

/** Where each filter is easy to hear, when it is chosen. */
export const FILTER_START_HZ: Record<AssetFilterType, number> = {
  off: DEFAULT_ASSET_SOUND.filter_hz, lowpass: 800, bandpass: 1200, highpass: 1500
}

const HZ = ASSET_SOUND_RANGES.filter_hz

/** Frequencies are heard in ratios, so the slider goes from 0 to 100 in equal ones. */
export function hzToSlider(hz: number): number {
  return (Math.log(hz / HZ.min) / Math.log(HZ.max / HZ.min)) * 100
}

export function sliderToHz(position: number): number {
  return Math.round(Number((HZ.min * (HZ.max / HZ.min) ** (position / 100)).toPrecision(3)))
}

/** Adds the comma-separated tags in `text`, or explains why it cannot. */
export function addTags(
  current: readonly string[],
  text: string,
  known: readonly string[]
): { tags: string[] } | { error: string } {
  const added = normalizeTags(text.split(','), known).filter((tag) => !hasTag({ tags: current }, tag))
  if (added.some((tag) => tag.length > TAG_MAX_LENGTH)) {
    return { error: t('editor.tagLength', { max: TAG_MAX_LENGTH }) }
  }
  if (current.length + added.length > MAX_TAGS) {
    return { error: t('editor.tagCount', { max: MAX_TAGS }) }
  }
  return { tags: [...current, ...added] }
}
