import { useSyncExternalStore } from 'react'
import { AssetPlayer } from './AssetPlayer'
import type { PlayingIds } from './AssetPlayer'

/** Ids of the assets that are playing now, on any screen. */
export function usePlayingIds(): PlayingIds {
  return useSyncExternalStore(AssetPlayer.subscribe, AssetPlayer.getPlayingIds)
}

/** If any asset is playing. It changes less often than the ids, and so does the screen that uses it. */
export function useIsPlaying(): boolean {
  return useSyncExternalStore(AssetPlayer.subscribe, () => AssetPlayer.getPlayingIds().size > 0)
}
