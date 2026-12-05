import type { Asset, Investigation, Playlist } from '../../shared/types/investigation.types'

/** 'none': nothing was chosen, or the choice was deleted. 'empty': the playlist has no track. */
export type ChaseMusicProblem = 'none' | 'empty' | null

type Choice = Pick<Investigation, 'chase_music_mode' | 'chase_playlist_id' | 'chase_music_asset_id'>

/**
 * Why a chase would keep the music of the scene although another one was asked
 * for. The playlists are null until they are read.
 */
export function chaseMusicProblem(
  { chase_music_mode: mode, chase_playlist_id: playlistId, chase_music_asset_id: trackId }: Choice,
  playlists: readonly Pick<Playlist, 'id' | 'items'>[] | null,
  assets: readonly Pick<Asset, 'id' | 'type'>[]
): ChaseMusicProblem {
  if (mode === 'track') return assets.some(({ id, type }) => id === trackId && type === 'music') ? null : 'none'
  if (mode !== 'playlist' || !playlists) return null
  const playlist = playlists.find(({ id }) => id === playlistId)
  if (!playlist) return 'none'
  return playlist.items.length > 0 ? null : 'empty'
}
