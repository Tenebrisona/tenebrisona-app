import { formatNumber, t } from '../../shared/i18n'
import { BOUT_EFFECT_RANGES, defaultBoutEffect } from '../../shared/psychological'
import type { BoutEffect } from '../../shared/psychological'

const { min: MIN_HZ, max: MAX_HZ } = BOUT_EFFECT_RANGES.cutoff_hz

/** The ear hears frequencies by their ratio, so each step of the control multiplies the last. */
export const MUFFLE_STEPS = 200

/** From 0, open, to MUFFLE_STEPS, the most muffled. */
export const hzToMuffle = (hz: number): number => Math.round((MUFFLE_STEPS * Math.log(MAX_HZ / hz)) / Math.log(MAX_HZ / MIN_HZ))

export const muffleToHz = (step: number): number => Math.round(MAX_HZ * (MIN_HZ / MAX_HZ) ** (step / MUFFLE_STEPS))

export function muffleText(hz: number): string {
  if (hz >= MAX_HZ) return t('psychological.notMuffled')
  const isKilo = hz >= 1000
  const value = isKilo ? hz / 1000 : hz
  return t('psychological.muffledAbove', {
    frequency: `${formatNumber(value, { maximumFractionDigits: isKilo && value < 10 ? 1 : 0 })} ${isKilo ? 'kHz' : 'Hz'}`
  })
}

type Interval = Pick<BoutEffect, 'min_interval_s' | 'max_interval_s'>

/** Moves one end up to the other, and never past it. */
export function moveInterval({ min_interval_s, max_interval_s }: Interval, end: keyof Interval, seconds: number): Interval {
  return end === 'min_interval_s'
    ? { min_interval_s: Math.min(seconds, max_interval_s), max_interval_s }
    : { min_interval_s, max_interval_s: Math.max(seconds, min_interval_s) }
}

export function isDefaultBout(bout: BoutEffect): boolean {
  const original = defaultBoutEffect(bout.kind)
  return bout.spatial_path === original.spatial_path && bout.rhythm === original.rhythm &&
    (Object.keys(BOUT_EFFECT_RANGES) as (keyof typeof BOUT_EFFECT_RANGES)[]).every((id) => bout[id] === original[id])
}
