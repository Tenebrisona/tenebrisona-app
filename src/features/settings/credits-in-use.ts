import { NATIVE_RECORDINGS } from '../../shared/native-recordings'
import type { NativeSoundConfig, NativeSoundId } from '../../shared/native-sounds'
import type { Asset } from '../../shared/types/investigation.types'

export interface CreditsInUse {
  /** The packs that some slot plays now, each author and license once. */
  packs: { name: string; authors: { author: string; license: string }[] }[]
  /** Whoever is in the recordings that came with the app and some slot plays, each author and license once. */
  recorded: { author: string; license: string }[]
  /** Some slot plays a file that the Keeper chose alone. */
  hasUncredited: boolean
  hasSynthetic: boolean
}

export function creditsInUse(
  configs: readonly Pick<NativeSoundConfig, 'slot_id' | 'mode' | 'custom_asset_id'>[], assets: readonly Pick<Asset, 'id' | 'credit'>[],
  recordings: readonly NativeSoundId[]
): CreditsInUse {
  const byId = new Map(assets.map((asset) => [asset.id, asset]))
  const packs = new Map<string, Map<string, { author: string; license: string }>>()
  const recorded = new Map<string, { author: string; license: string }>()
  let hasUncredited = false
  let hasSynthetic = false
  for (const { slot_id, mode, custom_asset_id } of configs) {
    const asset = mode === 'custom' && custom_asset_id !== null ? byId.get(custom_asset_id) : undefined
    if (!asset && recordings.includes(slot_id)) {
      for (const credit of NATIVE_RECORDINGS[slot_id]?.credits ?? []) recorded.set(`${credit.author}\n${credit.license}`, credit)
    } else if (!asset) {
      hasSynthetic = true
    } else if (!asset.credit) {
      hasUncredited = true
    } else {
      const { pack_name, author, license } = asset.credit
      const authors = packs.get(pack_name) ?? new Map()
      packs.set(pack_name, authors.set(`${author}\n${license}`, { author, license }))
    }
  }
  return { packs: [...packs].map(([name, authors]) => ({ name, authors: [...authors.values()] })), recorded: [...recorded.values()], hasUncredited, hasSynthetic }
}
