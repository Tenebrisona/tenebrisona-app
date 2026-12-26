import { musicSourceOf } from './continuous-scene'
import { selectEffects, selectLibrary } from './audio.store'
import type { Asset, ContinuousScene, InvestigationLoadout, Playlist, Scene, SoundboardScope } from '../shared/types/investigation.types'

export interface LoadoutSources {
  assets: readonly Asset[]
  playlists: readonly Playlist[]
  scenes: readonly Scene[]
  scope: SoundboardScope
  /** The sounds of the table, in the order of the Keeper. */
  chosenIds: InvestigationLoadout['asset_ids']
  /** The sounds of the linked collection. Null when there is none, or when it was deleted. */
  collectionIds: ReadonlySet<number> | null
}

/** What the Keeper finds in Ao Vivo, in order: the first nine effects and scenes have the keys. */
export interface SessionLoadout {
  /** The scope in use: without its collection, `collection` shows the whole library. */
  scope: SoundboardScope
  loops: Asset[]
  effects: Asset[]
  playlists: Playlist[]
  scenes: Scene[]
}

const isLoop = ({ type }: Asset) => type === 'music' || type === 'ambience'

/** The sounds of the table. The ones that the Keeper chose come first in every scope, and alone in `curated`. */
export function resolveSounds({ assets, scope, chosenIds, collectionIds }: Omit<LoadoutSources, 'playlists' | 'scenes'>): Asset[] {
  const library = selectLibrary(assets)
  const byId = new Map(library.map((asset) => [asset.id, asset]))
  const chosen = chosenIds.flatMap((id) => byId.get(id) ?? [])
  if (scope === 'curated') return chosen
  const isChosen = new Set(chosenIds)
  return [...chosen, ...library.filter(({ id }) => !isChosen.has(id) && (scope === 'all' || collectionIds === null || collectionIds.has(id)))]
}

/** A scene has nothing to play once every sound it used was removed. */
export function isPlayableScene(scene: Scene): boolean {
  return scene.kind === 'sequential' ? scene.steps.length > 0 : changesSomething(scene)
}

function changesSomething(scene: ContinuousScene): boolean {
  const { ambience_layers, stings, mythos_level, playlist_id, music_asset_id, music_stems } = scene
  const hasMusic = {
    stems: music_stems.length > 0,
    playlist: playlist_id !== null,
    track: music_asset_id !== null,
    silence: true,
    keep: false
  }[musicSourceOf(scene)]
  return hasMusic || ambience_layers.length > 0 || stings.length > 0 || mythos_level !== null
}

const byPosition = (a: { position: number; id: number }, b: { position: number; id: number }) => a.position - b.position || a.id - b.id

export function resolveSessionLoadout(sources: LoadoutSources): SessionLoadout {
  const sounds = resolveSounds(sources)
  const known = new Set(sources.assets.map(({ id }) => id))
  return {
    scope: sources.scope === 'collection' && sources.collectionIds === null ? 'all' : sources.scope,
    loops: sounds.filter(isLoop),
    effects: selectEffects(sounds),
    playlists: sources.playlists
      .filter(({ show_in_live, items }) => show_in_live === 1 && items.some(({ asset_id }) => known.has(asset_id)))
      .sort(byPosition),
    scenes: sources.scenes.filter((scene) => scene.show_in_live === 1 && isPlayableScene(scene)).sort(byPosition)
  }
}

/** The voices of the studio in Ao Vivo. None chosen means all of them. */
export function liveVoices<T extends { id: number }>(voices: readonly T[], chosenIds: InvestigationLoadout['voice_preset_ids']): T[] {
  const chosen = voices.filter(({ id }) => chosenIds.includes(id))
  return chosen.length > 0 ? chosen : [...voices]
}

/** The order after taking a sound in or out of the table: a new one goes to the end. */
export function toggleId(ids: readonly number[], id: number): number[] {
  return ids.includes(id) ? ids.filter((other) => other !== id) : [...ids, id]
}

/** The order after bringing a whole collection: what was there keeps its place and its key. */
export function addIds(ids: readonly number[], added: Iterable<number>): number[] {
  return [...new Set([...ids, ...added])]
}
