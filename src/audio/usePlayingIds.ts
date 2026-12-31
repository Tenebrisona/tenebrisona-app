import { useSyncExternalStore } from 'react'
import { AssetPlayer } from './AssetPlayer'
import { ChaseAudio } from './ChaseAudio'
import { ContinuousScenePlayer } from './ContinuousScenePlayer'
import { DeathVigil } from './DeathVigil'
import { NativeSoundPreview } from './NativeSoundPreview'
import { PushSuspense } from './PushSuspense'
import type { PlayingIds } from './AssetPlayer'

/** Ids of the assets that are playing now, on any screen. */
export function usePlayingIds(): PlayingIds {
  return useSyncExternalStore(AssetPlayer.subscribe, AssetPlayer.getPlayingIds)
}

/** If anything that "Parar tudo" ends is heard. It changes less often than the ids, and so does the screen that uses it. */
export function useIsPlaying(): boolean {
  const isAssetPlaying = useSyncExternalStore(AssetPlayer.subscribe, () => AssetPlayer.getPlayingIds().size > 0)
  const isPreviewing = useSyncExternalStore(NativeSoundPreview.subscribe, () => NativeSoundPreview.getPlaying() !== null)
  const isPushEnding = useSyncExternalStore(PushSuspense.subscribe, PushSuspense.isEnding)
  const isChaseEnding = useSyncExternalStore(ChaseAudio.subscribe, ChaseAudio.isEnding)
  const isVigil = useSyncExternalStore(DeathVigil.subscribe, DeathVigil.isPlaying)
  // Between two stings, a scene without ambiences has nothing playing
  const isSceneOn = useSyncExternalStore(ContinuousScenePlayer.subscribe, () => ContinuousScenePlayer.getState().scene !== null)
  return isAssetPlaying || isPreviewing || isPushEnding || isChaseEnding || isVigil || isSceneOn
}
