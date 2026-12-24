import { playStream } from './stream-playback'
import { AudioEngine } from '../AudioEngine'
import { speedOf } from '../asset-chain'
import { resolveTrim } from '../../shared/trim'
import type { Asset } from '../../shared/types/investigation.types'
import type { StreamOptions } from '../stream'
import type { FileScan } from './FileScan'

/**
 * Plays an open file inside its cut points, on the exact sample: `streamAsset` for the files where a
 * media element cannot do it. Resolves once it plays, with the position in the file.
 */
export function playScan(
  scan: FileScan,
  asset: Asset,
  destination: AudioNode,
  { signal, loops, onError, onEnded, from, speed = speedOf(asset), onEndsAt }: StreamOptions
): Promise<() => number> {
  const { start, end } = resolveTrim(asset, scan.duration)
  return new Promise((resolve, reject) => {
    signal.throwIfAborted()
    let hasStarted = false
    const first = Math.min(Math.max(from ?? start, start), end)
    const stream = playStream(
      scan,
      { start, end, from: first, loop: loops, speed },
      destination,
      {
        onStart: () => {
          hasStarted = true
          if (!loops) onEndsAt?.(AudioEngine.currentTime + (end - first) / speed)
          resolve(stream.position)
        },
        onEnded: () => onEnded?.(),
        onError: () => {
          // Before that, whoever waits for the start must hear of it: `onError` would look like a stop
          if (hasStarted) onError()
          else reject(new Error(`Asset ${asset.id} cannot be played`))
        }
      }
    )
    signal.addEventListener(
      'abort',
      () => {
        stream.stop()
        reject(signal.reason)
      },
      { once: true }
    )
  })
}
