import { musicSourceOf } from '../../state/continuous-scene'
import type { Asset, Playlist, Scene, SceneLayer } from '../../shared/types/investigation.types'

type CoveredAsset = Pick<Asset, 'id' | 'cover_file'>

/** The image behind a button: whose it is, and the name that changes with it. */
export type ButtonCover = { assetId: number; file: string }

/** An effect, a voice or a loop shows its own cover. */
export function soundCover(asset: CoveredAsset | undefined): ButtonCover | null {
  return asset?.cover_file ? { assetId: asset.id, file: asset.cover_file } : null
}

/**
 * The track that is on, or the first one with an image while nothing is. A track
 * without an image leaves the button plain: that of another would name the wrong music.
 */
export function playlistCover({ items }: Pick<Playlist, 'items'>, assets: readonly CoveredAsset[], playingId: number | null): ButtonCover | null {
  return playingId === null ? firstCover(items.map(({ asset_id }) => asset_id), assets) : coverOf(playingId, assets)
}

/** A continuous scene looks like its place: the ambience first, then the music and the stings. A sequence, like the first sound it plays. */
export function sceneCover(scene: Scene, assets: readonly CoveredAsset[], playlists: readonly Pick<Playlist, 'id' | 'items'>[]): ButtonCover | null {
  if (scene.kind === 'sequential') return firstCover(scene.steps.flatMap((step) => ('asset_id' in step && step.kind !== 'loop_stop' ? [step.asset_id] : [])), assets)
  const { music_stems, music_asset_id, playlist_id } = scene
  const music = {
    stems: () => enabledIds(music_stems),
    track: () => (music_asset_id === null ? [] : [music_asset_id]),
    playlist: () => playlists.find(({ id }) => id === playlist_id)?.items.map(({ asset_id }) => asset_id) ?? [],
    keep: () => [],
    silence: () => []
  }[musicSourceOf(scene)]()
  return firstCover([...enabledIds(scene.ambience_layers), ...music, ...enabledIds(scene.stings)], assets)
}

const enabledIds = (layers: readonly SceneLayer[]) => layers.filter(({ enabled }) => enabled === 1).map(({ asset_id }) => asset_id)

const coverOf = (id: number, assets: readonly CoveredAsset[]) => soundCover(assets.find((asset) => asset.id === id))

function firstCover(ids: readonly number[], assets: readonly CoveredAsset[]): ButtonCover | null {
  for (const id of ids) {
    const cover = coverOf(id, assets)
    if (cover) return cover
  }
  return null
}
