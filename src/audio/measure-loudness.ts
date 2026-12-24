import type { AssetMeasures } from '../shared/asset-metadata'
import type { Asset } from '../shared/types/investigation.types'

/** Stand-in until the loudness meter is merged. */
export async function measureAsset(asset: Asset): Promise<AssetMeasures> {
  throw new Error(`The loudness meter is not here yet, so asset ${asset.id} was not measured`)
}

/** The volume, from 0 to 1, that brings a sound to the target. Null when it cannot be told. */
export function levelVolume(levels: Pick<AssetMeasures, 'measured_lufs' | 'peak_db'>, target?: number): number | null {
  throw new Error(`The loudness meter is not here yet: ${levels.measured_lufs} to ${target}`)
}
