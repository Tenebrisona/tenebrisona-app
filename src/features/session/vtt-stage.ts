import { AssetPlayer } from '../../audio/AssetPlayer'
import { ContinuousScenePlayer } from '../../audio/ContinuousScenePlayer'
import { PlaylistPlayer } from '../../audio/PlaylistPlayer'
import { useAudioStore } from '../../state/audio.store'
import { useCollectionsStore } from '../../state/collections.store'
import { useLoadoutStore } from '../../state/loadout.store'
import { usePlaylistsStore } from '../../state/playlists.store'
import { useScenesStore } from '../../state/scenes.store'
import { useVolumeStore } from '../../state/volume.store'
import type { StageSource } from '../../state/vtt-link'
import { toStage } from '../../state/vtt-stage'
import type { Investigation } from '../../shared/types/investigation.types'
import { useInvestigationStore } from '../investigations/investigation.store'
import { useScenePlayer } from '../soundboard/scene-player'
import { readLoadout } from '../soundboard/useLoadout'
import { usePauseStore } from './session-mode'

/** What is on the table of this investigation, for the virtual tabletop. */
export const stageOf = (investigation: Pick<Investigation, 'id' | 'title'>): StageSource => ({
  read: () => {
    const { assets, sessionMode } = useAudioStore.getState()
    const { activeInvestigation } = useInvestigationStore.getState()
    const atmosphere = ContinuousScenePlayer.getState()
    return toStage({
      investigation: activeInvestigation?.id === investigation.id ? activeInvestigation : investigation,
      isLive: sessionMode === 'live',
      isPaused: usePauseStore.getState().isPaused,
      assets,
      playlists: usePlaylistsStore.getState().playlists,
      scenes: useScenesStore.getState().scenes,
      loadout: readLoadout(),
      playingIds: AssetPlayer.getPlayingIds(),
      playback: PlaylistPlayer.getState().playback,
      runningSceneId: useScenePlayer.getState().running?.scene.id ?? null,
      atmosphereId: atmosphere.scene?.id ?? null,
      hasStings: atmosphere.hasStings,
      volume: useVolumeStore.getState()
    })
  },
  subscribe: (listener) => {
    const unsubscribe = [
      ...[
        useAudioStore, useInvestigationStore, usePauseStore, usePlaylistsStore, useScenesStore, useLoadoutStore, useCollectionsStore, useScenePlayer, useVolumeStore
      ].map((store) => store.subscribe(listener)),
      ...[AssetPlayer, PlaylistPlayer, ContinuousScenePlayer].map((player) => player.subscribe(listener))
    ]
    return () => unsubscribe.forEach((stop) => stop())
  }
})
