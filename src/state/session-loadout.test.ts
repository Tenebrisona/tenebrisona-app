import { describe, expect, it } from 'vitest'
import { NEW_ASSET } from '../shared/testing/new-asset'
import type { Asset, AssetType, ContinuousScene, Playlist, Scene, SequentialScene } from '../shared/types/investigation.types'
import { addIds, isPlayableScene, liveVoices, resolveSessionLoadout, resolveSounds, toggleId } from './session-loadout'
import type { LoadoutSources } from './session-loadout'

const sound = (id: number, type: AssetType, change: Partial<Asset> = {}): Asset => ({ ...NEW_ASSET, id, title: `Som ${id}`, type, file_path: null, ...change })
const library = [
  sound(1, 'music'), sound(2, 'ambience'), sound(3, 'sfx'), sound(4, 'sfx'), sound(5, 'voice'), sound(6, 'sfx', { is_native_only: 1 })
]
const playlist = (id: number, position: number, change: Partial<Playlist> = {}): Playlist => ({
  id, investigation_id: 1, name: `P${id}`, mode: 'loop', show_in_live: 1, crossfade_ms: 3000, position, items: [{ id, playlist_id: id, asset_id: 1, position: 0 }], ...change
})
const base = { investigation_id: 1, notes: '', show_in_live: 1 as const }
const sequence = (id: number, position: number, change: Partial<SequentialScene> = {}): Scene =>
  ({ ...base, id, name: `S${id}`, position, kind: 'sequential', steps: [{ delay_ms: 0, kind: 'stop_all' }], ...change })
const atmosphere = (id: number, position: number, change: Partial<ContinuousScene> = {}): ContinuousScene => ({
  ...base, id, name: `C${id}`, position, kind: 'continuous', music_mode: 'silence', playlist_id: null, music_asset_id: null, music_volume: 1, use_music_stems: 0, music_stems: [], replaces_mythos_layers: 0, sting_mythos_scale: 0, spatial_stings: 0, mythos_level: null,
  ambience_layers: [], stings: [], sting_min_interval_s: 1, sting_max_interval_s: 2, crossfade_ms: 500, ...change
})
const from = (change: Partial<LoadoutSources> = {}): LoadoutSources =>
  ({ assets: library, playlists: [], scenes: [], scope: 'all', chosenIds: [], collectionIds: null, ...change })
const ids = (items: { id: number }[]) => items.map(({ id }) => id)

describe('the sounds of the table', () => {
  it('has only the chosen ones, in the order of the Keeper, in the chosen repertoire', () => {
    const { loops, effects } = resolveSessionLoadout(from({ scope: 'curated', chosenIds: [5, 2, 3, 99, 1] }))
    expect(ids(effects)).toEqual([5, 3])
    expect(ids(loops)).toEqual([2, 1])
    expect(resolveSounds(from({ scope: 'curated' }))).toEqual([])
  })

  it('has the collection after the pinned ones, which may be out of it', () => {
    expect(ids(resolveSounds(from({ scope: 'collection', chosenIds: [4], collectionIds: new Set([1, 3, 4]) })))).toEqual([4, 1, 3])
    expect(resolveSounds(from({ scope: 'collection', collectionIds: new Set() }))).toEqual([])
  })

  it('has the whole library without a collection, and never a sound that is only of the app', () => {
    const loadout = resolveSessionLoadout(from({ scope: 'collection', chosenIds: [6] }))
    expect(loadout.scope).toBe('all')
    expect(ids(loadout.effects)).toEqual([3, 4, 5])
    expect(ids(resolveSounds(from({ chosenIds: [5] })))).toEqual([5, 1, 2, 3, 4])
  })
})

it('has only the scenes and playlists marked for Ao Vivo that can play, by position', () => {
  const { scenes, playlists } = resolveSessionLoadout(from({
    playlists: [playlist(1, 2), playlist(2, 0), playlist(3, 1, { show_in_live: 0 }), playlist(4, 3, { items: [] })],
    scenes: [sequence(1, 3), atmosphere(2, 1), sequence(3, 0, { show_in_live: 0 }), sequence(4, 2, { steps: [] })]
  }))
  expect(ids(playlists)).toEqual([2, 1])
  expect(ids(scenes)).toEqual([2, 1])
})

it('tells an atmosphere that lost everything it had', () => {
  const layer = { asset_id: 2, volume: 1, enabled: 1 as const, levels_mask: 7 }
  expect(isPlayableScene(atmosphere(1, 0, { music_mode: 'keep' }))).toBe(false)
  expect(isPlayableScene(atmosphere(1, 0, { music_mode: 'playlist' }))).toBe(false)
  expect(isPlayableScene(atmosphere(1, 0, { music_mode: 'keep', mythos_level: 3 }))).toBe(true)
  expect(isPlayableScene(atmosphere(1, 0, { music_mode: 'track', music_asset_id: 1 }))).toBe(true)
  expect(isPlayableScene(atmosphere(1, 0, { music_mode: 'keep', stings: [layer] }))).toBe(true)
  expect(isPlayableScene(atmosphere(1, 0, { use_music_stems: 1, music_stems: [layer] }))).toBe(true)
  expect(isPlayableScene(atmosphere(1, 0, { use_music_stems: 1 }))).toBe(false)
})

it('shows every voice until the Keeper chooses, also when the chosen ones are gone', () => {
  const voices = [{ id: 1 }, { id: 2 }]
  expect(liveVoices(voices, [])).toEqual(voices)
  expect(liveVoices(voices, [2, 9])).toEqual([{ id: 2 }])
  expect(liveVoices(voices, [9])).toEqual(voices)
})

it('keeps the keys of what was there when something comes in', () => {
  expect(toggleId([3, 1], 2)).toEqual([3, 1, 2])
  expect(toggleId([3, 1, 2], 1)).toEqual([3, 2])
  expect(addIds([3, 1], [1, 2, 3, 4])).toEqual([3, 1, 2, 4])
})
