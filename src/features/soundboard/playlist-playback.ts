import { useSyncExternalStore } from 'react'
import { PlaylistPlayer } from '../../audio/PlaylistPlayer'
import type { PlayablePlaylist, PlaylistState } from '../../audio/PlaylistPlayer'
import { useAudioStore } from '../../state/audio.store'
import { usePlaylistsStore } from '../../state/playlists.store'
import type { Asset, Playlist } from '../../shared/types/investigation.types'
import { useInvestigationStore } from '../investigations/investigation.store'
import { useSessionLogStore } from '../investigations/session-log.store'

/** Joins the items with the library. Sounds that are no longer there are left out. */
export function toPlayable({ id, name, mode, items }: Playlist, assets: Asset[]): PlayablePlaylist {
  const tracks = items.flatMap((item) => {
    const asset = assets.find((asset) => asset.id === item.asset_id)
    return asset ? [{ itemId: item.id, asset }] : []
  })
  return { id, name, mode, tracks }
}

export function usePlaylistState(): PlaylistState {
  return useSyncExternalStore(PlaylistPlayer.subscribe, PlaylistPlayer.getState)
}

export function togglePlaylist(id: number): void {
  if (PlaylistPlayer.getState().playback?.playlistId === id) {
    PlaylistPlayer.stop()
    return
  }
  const { investigationId } = usePlaylistsStore.getState()
  PlaylistPlayer.play({
    read: () => {
      const playlist = usePlaylistsStore.getState().playlists.find((item) => item.id === id)
      return playlist && toPlayable(playlist, useAudioStore.getState().assets)
    },
    onTrack: (asset, playlist, askedAt) => {
      // The music goes on after the Keeper leaves, but then there is no session to record it in
      if (investigationId === null || useInvestigationStore.getState().activeInvestigation?.id !== investigationId) return
      const payload = { assetId: asset.id, title: asset.title, playlist: playlist.name }
      useSessionLogStore.getState().addEntry(investigationId, 'track_played', payload, askedAt)
    }
  })
}
