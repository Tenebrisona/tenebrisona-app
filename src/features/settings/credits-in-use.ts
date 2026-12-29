import { APP_STINGERS } from '../../shared/app-stingers'
import type { AppStingerId } from '../../shared/app-stingers'
import { CHASE_RECORDINGS, NATIVE_RECORDINGS, slotOfRecording } from '../../shared/native-recordings'
import type { RecordingId } from '../../shared/native-recordings'
import type { NativeSoundConfig } from '../../shared/native-sounds'
import { SOUND_SOURCES } from '../../shared/sound-sources'
import type { SoundSource, SoundSourceId } from '../../shared/sound-sources'
import type { Asset } from '../../shared/types/investigation.types'

export interface CreditsInUse {
  /** The packs that some slot plays now, each author and license once. */
  packs: { name: string; authors: { author: string; license: string }[] }[]
  /** What is in the recordings that some slot plays, and in the stings that came with the app. */
  recorded: SoundSource[]
  /** Some slot plays a file that the Keeper chose alone. */
  hasUncredited: boolean
  hasSynthetic: boolean
}

export function creditsInUse(
  configs: readonly Pick<NativeSoundConfig, 'slot_id' | 'mode' | 'custom_asset_id'>[], assets: readonly Pick<Asset, 'id' | 'credit'>[],
  recordings: readonly RecordingId[], stingers: readonly AppStingerId[]
): CreditsInUse {
  const byId = new Map(assets.map((asset) => [asset.id, asset]))
  const packs = new Map<string, Map<string, { author: string; license: string }>>()
  const recorded = new Set<SoundSourceId>(stingers.flatMap((id) => APP_STINGERS[id].sources))
  let hasUncredited = false
  let hasSynthetic = false
  for (const { slot_id, mode, custom_asset_id } of configs) {
    const asset = mode === 'custom' && custom_asset_id !== null ? byId.get(custom_asset_id) : undefined
    if (!asset && recordings.includes(slot_id)) {
      for (const id of recordings.filter((id) => slotOfRecording(id) === slot_id)) {
        for (const source of { ...NATIVE_RECORDINGS, ...CHASE_RECORDINGS }[id]?.sources ?? []) recorded.add(source)
      }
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
  return { packs: [...packs].map(([name, authors]) => ({ name, authors: [...authors.values()] })), recorded: [...recorded].map((id) => SOUND_SOURCES[id]), hasUncredited, hasSynthetic }
}
