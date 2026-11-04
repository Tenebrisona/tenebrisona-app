import { expect, it } from 'vitest'
import { readContinuousDraft, toContinuousDraft, toggleLayer } from './continuous-form'
import type { Asset, ContinuousScene } from '../../shared/types/investigation.types'

const assets = [{ id: 1, type: 'music' }, { id: 2, type: 'ambience' }, { id: 3, type: 'sfx' }, { id: 4, type: 'voice' }] as Asset[]
const scene: ContinuousScene = {
  id: 9, investigation_id: 1, name: 'Cais', notes: '', show_in_live: 1, position: 0, kind: 'continuous', music_mode: 'track', playlist_id: null,
  music_asset_id: 1, music_volume: 0.6, mythos_level: 2, ambience_layers: [{ asset_id: 2, volume: 0.4, enabled: 0 }],
  stings: [{ asset_id: 3, volume: 1, enabled: 1 }, { asset_id: 4, volume: 0.5, enabled: 1 }], sting_min_interval_s: 7.5, sting_max_interval_s: 30, crossfade_ms: 4000
}
const draft = toContinuousDraft(scene, assets)

it('gives back the scene it received, with the layers that are off', () => {
  const { kind, music_mode, playlist_id, music_asset_id, music_volume, mythos_level, ambience_layers, stings, sting_min_interval_s, sting_max_interval_s, crossfade_ms } = scene
  expect(readContinuousDraft(draft)).toEqual({
    fields: { kind, music_mode, playlist_id, music_asset_id, music_volume, mythos_level, ambience_layers, stings, sting_min_interval_s, sting_max_interval_s, crossfade_ms }
  })
})

it('asks again for a sound that changed type', () => {
  const changed = toContinuousDraft(scene, assets.map((asset) => ({ ...asset, type: 'sfx' })))
  expect(changed).toMatchObject({ musicId: null, layers: [], stings: [{ asset_id: 3 }, { asset_id: 4 }] })
  expect(readContinuousDraft(changed)).toMatchObject({ field: 'music' })
})

it('says what is missing, and where', () => {
  expect(readContinuousDraft(toContinuousDraft(undefined, assets))).toEqual({ problem: 'Escolha pelo menos uma trilha, um ambiente, um sting ou um nível.' })
  expect(readContinuousDraft({ ...draft, musicMode: 'playlist' })).toMatchObject({ field: 'playlist' })
  for (const [minWait, maxWait, field] of [['x', '9', 'min'], ['', '9', 'min'], ['0,5', '9', 'min'], ['5', '601', 'max'], ['9', '8', 'max']] as const) {
    expect(readContinuousDraft({ ...draft, minWait, maxWait })).toMatchObject({ field })
  }
  expect(readContinuousDraft({ ...draft, minWait: '1,5', maxWait: '1.5' })).toMatchObject({ fields: { sting_min_interval_s: 1.5, sting_max_interval_s: 1.5 } })
})

it('saves only the music of the chosen mode', () => {
  expect(readContinuousDraft({ ...draft, musicMode: 'silence' })).toMatchObject({ fields: { music_mode: 'silence', music_asset_id: null, playlist_id: null } })
})

it('puts a layer at the end, and takes it out', () => {
  const added = toggleLayer(draft.stings, 7)
  expect(added.at(-1)).toEqual({ asset_id: 7, volume: 1, enabled: 1 })
  expect(toggleLayer(added, 3).map(({ asset_id }) => asset_id)).toEqual([4, 7])
})
