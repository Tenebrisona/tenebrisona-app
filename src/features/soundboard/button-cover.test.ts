import { describe, expect, it } from 'vitest'
import type { ContinuousScene, SceneLayer, SequentialScene } from '../../shared/types/investigation.types'
import { playlistCover, sceneCover, soundCover } from './button-cover'

const PLAIN = 1
const RAIN = 2
const CELLO = 3
const THUNDER = 4
const ASSETS = [
  { id: PLAIN, cover_file: null },
  { id: RAIN, cover_file: 'rain.png' },
  { id: CELLO, cover_file: 'cello.jpg' },
  { id: THUNDER, cover_file: 'thunder.webp' }
]
const GONE = 99
const rain = { assetId: RAIN, file: 'rain.png' }
const cello = { assetId: CELLO, file: 'cello.jpg' }
const thunder = { assetId: THUNDER, file: 'thunder.webp' }

const playlist = (...ids: number[]) => ({ id: 7, items: ids.map((asset_id, position) => ({ id: position + 1, playlist_id: 7, asset_id, position })) })
const layer = (asset_id: number, enabled: 0 | 1 = 1): SceneLayer => ({ asset_id, volume: 1, enabled, levels_mask: 7 })
const base = { id: 1, investigation_id: 1, name: 'Porto', notes: '', show_in_live: 1, position: 0 } as const
const continuous = (data: Partial<ContinuousScene>): ContinuousScene => ({
  ...base, kind: 'continuous', music_mode: 'keep', playlist_id: null, music_asset_id: null, music_volume: 1, use_music_stems: 0, music_stems: [], replaces_mythos_layers: 0, sting_mythos_scale: 0, spatial_stings: 0, mythos_level: null,
  ambience_layers: [], stings: [], sting_min_interval_s: 30, sting_max_interval_s: 60, crossfade_ms: 2500, ...data
})
const sequential = (steps: SequentialScene['steps']): SequentialScene => ({ ...base, kind: 'sequential', steps })

describe('soundCover', () => {
  it('is the cover of the sound itself', () => {
    expect(soundCover(ASSETS[1])).toEqual(rain)
  })

  it('is nothing without an image, or without the sound', () => {
    expect(soundCover(ASSETS[0])).toBeNull()
    expect(soundCover({ id: RAIN, cover_file: '' })).toBeNull()
    expect(soundCover(undefined)).toBeNull()
  })
})

describe('playlistCover', () => {
  it('shows the first track with an image while nothing plays', () => {
    expect(playlistCover(playlist(PLAIN, GONE, CELLO, RAIN), ASSETS, null)).toEqual(cello)
  })

  it('shows the track that plays, and nothing when that one has no image', () => {
    expect(playlistCover(playlist(CELLO, RAIN, PLAIN), ASSETS, RAIN)).toEqual(rain)
    expect(playlistCover(playlist(CELLO, RAIN, PLAIN), ASSETS, PLAIN)).toBeNull()
  })

  it('is nothing for an empty playlist, or one without images', () => {
    expect(playlistCover(playlist(), ASSETS, null)).toBeNull()
    expect(playlistCover(playlist(PLAIN), ASSETS, null)).toBeNull()
  })
})

describe('sceneCover, continuous', () => {
  const cover = (data: Partial<ContinuousScene>) => sceneCover(continuous(data), ASSETS, [playlist(PLAIN, CELLO)])

  it('takes the first layer that is on and has an image, before the music and the stings', () => {
    expect(cover({ ambience_layers: [layer(THUNDER, 0), layer(PLAIN), layer(RAIN)], music_mode: 'track', music_asset_id: CELLO, stings: [layer(THUNDER)] })).toEqual(rain)
  })

  it('falls back to the track or to the playlist', () => {
    expect(cover({ ambience_layers: [layer(PLAIN)], music_mode: 'track', music_asset_id: CELLO, stings: [layer(THUNDER)] })).toEqual(cello)
    expect(cover({ music_mode: 'playlist', playlist_id: 7, stings: [layer(THUNDER)] })).toEqual(cello)
    expect(cover({ use_music_stems: 1, music_stems: [layer(RAIN, 0), layer(CELLO)], stings: [layer(THUNDER)] })).toEqual(cello)
  })

  it('ignores a music that the mode does not play, and a playlist that is gone', () => {
    expect(cover({ music_mode: 'silence', music_asset_id: CELLO, playlist_id: 7, stings: [layer(THUNDER)] })).toEqual(thunder)
    expect(cover({ music_mode: 'keep', music_asset_id: CELLO })).toBeNull()
    expect(cover({ music_mode: 'playlist', playlist_id: 8 })).toBeNull()
  })

  it('ends with the first sting that is on', () => {
    expect(cover({ stings: [layer(CELLO, 0), layer(PLAIN), layer(THUNDER)] })).toEqual(thunder)
    expect(cover({ stings: [layer(PLAIN)] })).toBeNull()
  })
})

describe('sceneCover, sequential', () => {
  it('takes the first step whose sound has an image', () => {
    const scene = sequential([
      { delay_ms: 0, kind: 'level', level: 2 }, { delay_ms: 0, kind: 'effect', asset_id: PLAIN },
      { delay_ms: 0, kind: 'loop_start', asset_id: RAIN }, { delay_ms: 0, kind: 'effect', asset_id: THUNDER }
    ])
    expect(sceneCover(scene, ASSETS, [])).toEqual(rain)
  })

  it('skips a sound that the scene only stops', () => {
    expect(sceneCover(sequential([{ delay_ms: 0, kind: 'loop_stop', asset_id: RAIN }, { delay_ms: 0, kind: 'effect', asset_id: THUNDER }]), ASSETS, [])).toEqual(thunder)
  })

  it('is nothing without a sound, or without an image', () => {
    expect(sceneCover(sequential([]), ASSETS, [])).toBeNull()
    expect(sceneCover(sequential([{ delay_ms: 0, kind: 'vacuum_on' }, { delay_ms: 0, kind: 'effect', asset_id: PLAIN }]), ASSETS, [])).toBeNull()
  })
})
