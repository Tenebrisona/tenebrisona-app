import { expect, it } from 'vitest'
import { soundsInUse } from './sounds-in-use'
import type { Playlist, Scene } from '../shared/types/investigation.types'

it('finds every sound that the scenes, the playlists and the table may play', () => {
  const scenes = [
    { kind: 'sequential', steps: [{ kind: 'loop', asset_id: 1, delay_ms: 0 }, { kind: 'stop_all', delay_ms: 0 }] },
    { kind: 'continuous', music_asset_id: 2, music_stems: [{ asset_id: 7 }], ambience_layers: [{ asset_id: 3 }], stings: [{ asset_id: 4 }] },
    { kind: 'continuous', music_asset_id: null, music_stems: [], ambience_layers: [], stings: [] }
  ] as unknown as Scene[]
  const playlists = [{ items: [{ asset_id: 5 }, { asset_id: 1 }] }] as unknown as Playlist[]
  expect([...soundsInUse({ scenes, playlists, chosenIds: [6, 2] })].sort()).toEqual([1, 2, 3, 4, 5, 6, 7])
})
