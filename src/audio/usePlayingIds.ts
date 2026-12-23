import { useSyncExternalStore } from 'react'
import { AssetPlayer } from './AssetPlayer'
import type { PlayingIds } from './AssetPlayer'

/** Ids of the assets that are playing now, on any screen. */
export function usePlayingIds(): PlayingIds {
  return useSyncExternalStore(AssetPlayer.subscribe, AssetPlayer.getPlayingIds)
}
