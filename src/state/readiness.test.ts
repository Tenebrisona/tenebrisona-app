import { expect, it } from 'vitest'
import { missingTonight } from './readiness'
import type { SessionLoadout } from './session-loadout'
import type { Asset, Playlist, Scene } from '../shared/types/investigation.types'

const assets = [1, 2, 3, 4, 5, 6].map((id) => ({ id, missing_flag: id === 6 ? 0 : 1 })) as Asset[]
const hidden = { id: 7, items: [{ asset_id: 4 }] } as Playlist
const loadout = (data: object) => ({ scope: 'all', loops: [], effects: [], playlists: [], scenes: [], ...data }) as unknown as SessionLoadout
const missing = (data: object) => missingTonight(loadout(data), assets, [hidden]).map(({ id }) => id)

it('finds the missing sounds of everything that Ao Vivo shows, once each', () => {
  expect(missing({})).toEqual([])
  expect(missing({
    effects: [assets[0], assets[5]],
    playlists: [{ items: [{ asset_id: 1 }, { asset_id: 2 }] }],
    scenes: [{ kind: 'sequential', steps: [{ kind: 'effect', asset_id: 3 }, { kind: 'vacuum_on' }] }] as Scene[]
  })).toEqual([1, 2, 3])
})

it('looks inside the playlist of a continuous scene, and leaves out the layers that are off', () => {
  const scene = {
    kind: 'continuous', music_mode: 'playlist', playlist_id: 7, music_asset_id: 1,
    ambience_layers: [{ asset_id: 5, enabled: 1 }, { asset_id: 2, enabled: 0 }], stings: [{ asset_id: 3, enabled: 1 }]
  }
  expect(missing({ scenes: [scene] })).toEqual([3, 4, 5])
  expect(missing({ scenes: [{ ...scene, music_mode: 'track' }] })).toEqual([1, 3, 5])
  expect(missing({ scenes: [{ ...scene, music_mode: 'keep' }] })).toEqual([3, 5])
  const music_stems = [{ asset_id: 2, enabled: 1 }, { asset_id: 4, enabled: 0 }]
  expect(missing({ scenes: [{ ...scene, use_music_stems: 1, music_stems }] })).toEqual([2, 3, 5])
})
