import { expect, it } from 'vitest'
import { readContinuousDraft, toContinuousDraft, toggleLayer } from './continuous-form'
import type { Asset, ContinuousScene } from '../../shared/types/investigation.types'

const assets = [{ id: 1, type: 'music' }, { id: 2, type: 'ambience' }, { id: 3, type: 'sfx' }, { id: 4, type: 'voice' }] as Asset[]
const scene: ContinuousScene = {
  id: 9, investigation_id: 1, name: 'Cais', notes: '', show_in_live: 1, position: 0, kind: 'continuous', music_mode: 'track', playlist_id: null,
  music_asset_id: 1, music_volume: 0.6, use_music_stems: 0, music_stems: [], replaces_mythos_layers: 0, sting_mythos_scale: 0, mythos_level: 2, ambience_layers: [{ asset_id: 2, volume: 0.4, enabled: 0, levels_mask: 7 }],
  stings: [{ asset_id: 3, volume: 1, enabled: 1, levels_mask: 7 }, { asset_id: 4, volume: 0.5, enabled: 1, levels_mask: 7 }], sting_min_interval_s: 7.5, sting_max_interval_s: 30, crossfade_ms: 4000
}
const draft = toContinuousDraft(scene, assets)

it('gives back the scene it received, with the layers that are off', () => {
  const { id, investigation_id, name, notes, show_in_live, position } = scene
  const result = readContinuousDraft(draft)
  expect('fields' in result && { ...result.fields, id, investigation_id, name, notes, show_in_live, position }).toEqual(scene)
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

it('keeps the layers of the music, and only while they are the music', () => {
  const stems = [{ asset_id: 1, volume: 0.5, enabled: 1, levels_mask: 6 }, { asset_id: 3, volume: 1, enabled: 1, levels_mask: 7 }] as const
  const layered = toContinuousDraft({ ...scene, music_mode: 'keep', use_music_stems: 1, music_stems: [...stems], replaces_mythos_layers: 1, sting_mythos_scale: 1 }, assets)
  // The second one is not a music anymore
  expect(layered).toMatchObject({ musicMode: 'stems', stems: [stems[0]], replacesMythos: true, scalesStings: true })
  const saved = { use_music_stems: 1, music_mode: 'keep', music_stems: [stems[0]], music_asset_id: null, replaces_mythos_layers: 1, sting_mythos_scale: 1 }
  expect(readContinuousDraft(layered)).toMatchObject({ fields: saved })
  expect(readContinuousDraft({ ...layered, musicMode: 'silence' })).toMatchObject({ fields: { use_music_stems: 0, music_stems: [], replaces_mythos_layers: 0 } })
  expect(readContinuousDraft({ ...layered, stems: [] })).toMatchObject({ field: 'stems' })
})

it('puts a layer at the end, and takes it out', () => {
  const added = toggleLayer(draft.stings, 7)
  expect(added.at(-1)).toEqual({ asset_id: 7, volume: 1, enabled: 1, levels_mask: 7 })
  expect(toggleLayer(added, 3).map(({ asset_id }) => asset_id)).toEqual([4, 7])
})
