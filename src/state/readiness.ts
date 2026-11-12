import type { Asset, Playlist, Scene } from '../shared/types/investigation.types'
import { musicSourceOf } from './continuous-scene'
import type { SessionLoadout } from './session-loadout'

function soundsOfScene(scene: Scene, playlists: readonly Playlist[]): number[] {
  if (scene.kind === 'sequential') return scene.steps.flatMap((step) => ('asset_id' in step ? [step.asset_id] : []))
  const { ambience_layers, stings, music_stems, music_asset_id, playlist_id } = scene
  const source = musicSourceOf(scene)
  const music = source === 'track' ? [music_asset_id] : source === 'playlist' ? soundsOf(playlists.filter(({ id }) => id === playlist_id)) : []
  const layers = [...(source === 'stems' ? music_stems : []), ...ambience_layers, ...stings]
  return [...layers.filter(({ enabled }) => enabled === 1).map(({ asset_id }) => asset_id), ...music.filter((id) => id !== null)]
}

const soundsOf = (playlists: readonly Playlist[]) => playlists.flatMap(({ items }) => items.map(({ asset_id }) => asset_id))

/** The sounds that Ao Vivo may ask for tonight and whose file was not found. A playlist that only feeds a scene counts too. */
export function missingTonight(loadout: SessionLoadout, assets: readonly Asset[], playlists: readonly Playlist[]): Asset[] {
  const needed = new Set([
    ...[...loadout.effects, ...loadout.loops].map(({ id }) => id),
    ...soundsOf(loadout.playlists),
    ...loadout.scenes.flatMap((scene) => soundsOfScene(scene, playlists))
  ])
  return assets.filter(({ id, missing_flag }) => missing_flag === 1 && needed.has(id))
}
