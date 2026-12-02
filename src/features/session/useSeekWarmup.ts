import { useEffect } from 'react'
import { stopSeekWarmup, warmSeekIndexes } from '../../audio/peaks/seek-warmup'
import { useAudioStore } from '../../state/audio.store'
import { useLoadoutStore } from '../../state/loadout.store'
import { usePlaylistsStore } from '../../state/playlists.store'
import { useScenesStore } from '../../state/scenes.store'
import { soundsInUse } from '../../state/sounds-in-use'

/** Prepares the long sounds as they enter a scene, a playlist or the table, so that the first play does not wait. */
export function useSeekWarmup(): void {
  useEffect(() => {
    const warm = () => {
      const ids = soundsInUse({
        scenes: useScenesStore.getState().scenes,
        playlists: usePlaylistsStore.getState().playlists,
        chosenIds: useLoadoutStore.getState().assetIds
      })
      warmSeekIndexes(useAudioStore.getState().assets.filter(({ id }) => ids.has(id)))
    }
    warm()
    const unsubscribe = [useScenesStore, usePlaylistsStore, useLoadoutStore].map((store) => store.subscribe(warm))
    return () => {
      unsubscribe.forEach((stop) => stop())
      stopSeekWarmup()
    }
  }, [])
}
