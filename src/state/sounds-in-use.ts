import type { Playlist, Scene } from '../shared/types/investigation.types'

/** Every sound that the scenes, the playlists and the table of an investigation may play. */
export function soundsInUse({ scenes, playlists, chosenIds }: { scenes: readonly Scene[]; playlists: readonly Playlist[]; chosenIds: readonly number[] }): Set<number> {
  const ids = new Set(chosenIds)
  for (const { items } of playlists) for (const { asset_id } of items) ids.add(asset_id)
  for (const scene of scenes) {
    if (scene.kind === 'sequential') {
      for (const step of scene.steps) if ('asset_id' in step && step.asset_id) ids.add(step.asset_id)
      continue
    }
    if (scene.music_asset_id !== null) ids.add(scene.music_asset_id)
    for (const { asset_id } of [...scene.music_stems, ...scene.ambience_layers, ...scene.stings]) ids.add(asset_id)
  }
  return ids
}
