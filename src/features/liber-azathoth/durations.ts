import { openMedia, releaseMedia } from '../../audio/AssetSource'
import type { Asset } from '../../shared/types/investigation.types'

/** A rest between files, so that a large library is read without the screen feeling it. */
const PAUSE_MS = 40

/** The files that did not tell their length. They are not asked again until the app closes. */
const failed = new Set<number>()

export const needsDuration = ({ id, duration_ms, missing_flag }: Asset): boolean => duration_ms === null && missing_flag === 0 && !failed.has(id)

/** The ones in view first. */
export function nextUnmeasured(assets: readonly Asset[], inView: ReadonlySet<number>): Asset | undefined {
  return assets.find((asset) => inView.has(asset.id) && needsDuration(asset)) ?? assets.find(needsDuration)
}

async function readDurationMs(id: number, signal: AbortSignal): Promise<number> {
  const element = await openMedia(id, signal)
  const { duration } = element
  releaseMedia(element)
  if (!Number.isFinite(duration) || duration < 0) throw new Error('The file does not declare its duration')
  return Math.round(duration * 1000)
}

/** Fills the missing durations, one file at a time, until there is none or `signal` aborts. */
export async function fillDurations(
  next: () => Asset | undefined,
  save: (id: number, durationMs: number) => Promise<void>,
  signal: AbortSignal,
  read = readDurationMs
): Promise<void> {
  while (!signal.aborted) {
    const asset = next()
    if (!asset) return
    try {
      const durationMs = await read(asset.id, signal)
      if (signal.aborted) return
      await save(asset.id, durationMs)
    } catch (cause) {
      if (signal.aborted) return
      console.warn(`[Library] could not read the duration of asset ${asset.id}`, cause)
      failed.add(asset.id)
    }
    await new Promise((resolve) => setTimeout(resolve, PAUSE_MS))
  }
}
