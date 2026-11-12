import { MAX_DECODED_SECONDS } from '../AssetSource'
import type { Asset } from '../../shared/types/investigation.types'
import { FileScan } from './FileScan'

/** Whether the first play from the middle would wait for the whole file to be read: a long MP3 or AAC, or one of unknown length. */
const needsIndex = ({ file_path, duration_ms, missing_flag }: Asset) =>
  missing_flag !== 1 && /\.(mp3|aac)$/i.test(file_path ?? '') && (duration_ms === null || duration_ms > MAX_DECODED_SECONDS * 1000)

/** The ones that were already looked at since the app opened, by the file that they had. */
const seen = new Set<string>()
let queue: Promise<void> = Promise.resolve()

/**
 * Reads the long files that a session may use before anybody asks for them, one at a time and in a worker, so
 * that each one starts at once. It costs almost nothing for a file that an earlier session already read.
 */
export function warmSeekIndexes(assets: readonly Asset[]): void {
  for (const asset of assets) {
    const key = `${asset.id} ${asset.file_path}`
    if (!needsIndex(asset) || seen.has(key)) continue
    seen.add(key)
    queue = queue.then(async () => {
      const scan = new FileScan()
      // It is kept by `open`. A file that cannot be read says so when it is played
      await scan.open(asset.id).catch((error: unknown) => console.warn('[warmSeekIndexes]', asset.id, error))
      scan.close()
    })
  }
}
