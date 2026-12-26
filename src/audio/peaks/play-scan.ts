import { playStream } from './stream-playback'
import { speedOf } from '../asset-chain'
import type { ReadPosition } from '../AssetSource'
import { resolveLoop } from '../loop-range'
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
  { signal, loops, onError, onEnded, from, speed = speedOf(asset), onEndsAt, startAt, at }: StreamOptions & { at?: number }
): Promise<ReadPosition> {
  const range = resolveLoop(asset, scan.duration, loops)
  const { start, end, repeat } = range
  return new Promise((resolve, reject) => {
    signal.throwIfAborted()
    let hasStarted = false
    const first = Math.min(Math.max(from ?? start, start), end)
    const stream = playStream(
      scan,
      { repeat, end, from: first, loop: loops, speed, at },
      destination,
      {
        onStart: () => {
          hasStarted = true
          resolve(Object.assign(() => stream.position(), { range: () => range }))
        },
        onEndsAt,
        startAt,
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
