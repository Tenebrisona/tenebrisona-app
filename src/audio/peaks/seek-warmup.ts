import { MAX_DECODED_SECONDS } from '../AssetSource'
import type { Asset } from '../../shared/types/investigation.types'
import { FileScan } from './FileScan'

/** Whether the first play from the middle would wait for the whole file to be read: a long MP3 or AAC, or one of unknown length. */
const needsIndex = ({ file_path, duration_ms, missing_flag }: Asset) =>
  missing_flag !== 1 && /\.(mp3|aac)$/i.test(file_path ?? '') && (duration_ms === null || duration_ms > MAX_DECODED_SECONDS * 1000)

const keyOf = ({ id, file_path }: Asset) => `${id} ${file_path}`

/** The ones that were already looked at since the app opened, by the file that they had. */
const seen = new Set<string>()
/** The ones that go on when a session is over. */
const imported = new Set<string>()
let waiting: Asset[] = []
let current: { asset: Asset; scan: FileScan } | null = null

/**
 * Reads the long files that a session may use before anybody asks for them, one at a time and in a worker, so
 * that each one starts at once. It costs almost nothing for a file that an earlier session already read.
 */
export function warmSeekIndexes(assets: readonly Asset[]): void {
  for (const asset of assets) {
    if (!needsIndex(asset) || seen.has(keyOf(asset))) continue
    seen.add(keyOf(asset))
    waiting.push(asset)
  }
  if (!current) void readNext()
}

/** The same for a file that has just been imported, wherever the Keeper goes next. */
export function warmImported(asset: Asset): void {
  if (needsIndex(asset)) imported.add(keyOf(asset))
  warmSeekIndexes([asset])
}

/** The session is over: what was not read yet waits for the next one, except what was imported. */
export function stopSeekWarmup(): void {
  const isOver = (asset: Asset) => !imported.has(keyOf(asset))
  for (const asset of waiting.filter(isOver)) seen.delete(keyOf(asset))
  waiting = waiting.filter((asset) => !isOver(asset))
  if (current && isOver(current.asset)) {
    seen.delete(keyOf(current.asset))
    current.scan.close()
    current = null
  }
  if (!current) void readNext()
}

async function readNext(): Promise<void> {
  const asset = waiting.shift()
  if (!asset) return
  const mine = { asset, scan: new FileScan() }
  current = mine
  try {
    // It is kept by `open`. A file that cannot be read says so when it is played
    await mine.scan.open(asset.id)
  } catch (error) {
    if (current === mine) console.warn('[warmSeekIndexes]', asset.id, error)
  }
  if (current !== mine) return
  imported.delete(keyOf(asset))
  mine.scan.close()
  current = null
  void readNext()
}
