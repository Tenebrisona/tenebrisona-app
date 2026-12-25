import { assetUrl } from '../../shared/local-audio'
import { MAX_TAGS, hasTag, normalizeTags, tagKey } from '../../shared/tags'
import type { Asset } from '../../shared/types/investigation.types'
import type { AssetMeasures } from '../../shared/asset-metadata'
import { isEffect } from '../../shared/sounds'

/** What a long action on many sounds tells, and how it is stopped. */
export interface Run {
  signal: AbortSignal
  onProgress: (done: number, total: number) => void
}

/** The ones that may become effects, which are decoded into memory, and the ones that may not. */
export async function splitByEffectLength(
  assets: readonly Asset[],
  check: (url: string) => Promise<void>,
  { signal, onProgress }: Run
): Promise<{ fit: Asset[]; out: Asset[] }> {
  const fit = assets.filter(({ type }) => isEffect(type))
  const out: Asset[] = []
  const loops = assets.filter(({ type }) => !isEffect(type))
  for (const [i, asset] of loops.entries()) {
    if (signal.aborted) break
    onProgress(i, loops.length)
    try {
      await check(assetUrl(asset.id))
      fit.push(asset)
    } catch {
      out.push(asset)
    }
  }
  return { fit, out }
}

export interface Meter {
  /** As it is now: it may be edited while it waits. Undefined when it was removed. */
  current: (id: number) => Asset | undefined
  measure: (asset: Asset) => Promise<AssetMeasures>
  volumeFor: (levels: Pick<AssetMeasures, 'measured_lufs' | 'peak_db'>) => number | null
  saveMeasures: (asset: Asset, measures: AssetMeasures) => Promise<void>
  saveVolume: (asset: Asset, volume: number) => Promise<void>
}

/** One sound at a time, so that it can be stopped and the app stays free. What was measured before is not read again. */
export async function levelAssets(assets: readonly Asset[], meter: Meter, { signal, onProgress }: Run): Promise<{ leveled: number; failed: Asset[] }> {
  let leveled = 0
  const failed: Asset[] = []
  for (const [i, { id }] of assets.entries()) {
    if (signal.aborted) break
    onProgress(i, assets.length)
    let asset = meter.current(id)
    if (!asset) continue
    try {
      let levels: Pick<AssetMeasures, 'measured_lufs' | 'peak_db'> = asset
      while (asset.measured_lufs === null || asset.peak_db === null) {
        const measures = await meter.measure(asset)
        if (signal.aborted) return { leveled, failed }
        const now = meter.current(id)
        if (!now) break
        const isSameCut = now.start_ms === asset.start_ms && now.end_ms === asset.end_ms
        asset = now
        // The levels are the ones of a cut
        levels = now
        if (!isSameCut) continue
        await meter.saveMeasures(asset, measures)
        levels = measures
        break
      }
      if (!meter.current(id)) continue
      const volume = meter.volumeFor(levels)
      if (volume === null) failed.push(asset)
      else {
        await meter.saveVolume(asset, volume)
        leveled++
      }
    } catch (cause) {
      console.warn(`[Library] could not level asset ${asset.id}`, cause)
      failed.push(asset)
    }
  }
  return { leveled, failed }
}

export const splitTags = (text: string, known: readonly string[] = []): string[] => normalizeTags(text.split(','), known)

/** How many sounds would pass the limit of tags, which refuses the change for all. */
export function countOverTagLimit(assets: readonly Asset[], add: readonly string[], remove: readonly string[]): number {
  const removed = new Set(remove.map(tagKey))
  return assets.filter(({ tags }) => {
    const kept = tags.filter((tag) => !removed.has(tagKey(tag)))
    return kept.length + add.filter((tag) => !hasTag({ tags: kept }, tag)).length > MAX_TAGS
  }).length
}

/** From the row clicked before to this one, in the order of the list. Only this one when the other left it. */
export function rangeOf(ids: readonly number[], from: number | null, to: number): number[] {
  const [start, end] = [from === null ? -1 : ids.indexOf(from), ids.indexOf(to)]
  if (start === -1 || end === -1) return [to]
  return ids.slice(Math.min(start, end), Math.max(start, end) + 1)
}
