import { expect, it } from 'vitest'
import { chaseMusicProblem } from './chase-music'

const item = { id: 1, playlist_id: 1, asset_id: 1, position: 0 }
const playlists = [{ id: 1, items: [item] }, { id: 2, items: [] }]
const assets = [{ id: 5, type: 'music' as const }, { id: 6, type: 'sfx' as const }]
const choice = (chase_music_mode: 'keep' | 'playlist' | 'track', chase_playlist_id: number | null = null, chase_music_asset_id: number | null = null) =>
  ({ chase_music_mode, chase_playlist_id, chase_music_asset_id })

it('has nothing to say when the music of the scene was asked for', () => {
  expect(chaseMusicProblem(choice('keep', 99, 99), playlists, assets)).toBeNull()
})

it('tells a playlist that was not chosen, was deleted or has no track', () => {
  expect(chaseMusicProblem(choice('playlist', 1), playlists, assets)).toBeNull()
  expect(chaseMusicProblem(choice('playlist'), playlists, assets)).toBe('none')
  expect(chaseMusicProblem(choice('playlist', 3), playlists, assets)).toBe('none')
  expect(chaseMusicProblem(choice('playlist', 2), playlists, assets)).toBe('empty')
  expect(chaseMusicProblem(choice('playlist', 3), null, assets)).toBeNull()
})

it('tells a track that was not chosen, was removed or is no longer music', () => {
  expect(chaseMusicProblem(choice('track', null, 5), playlists, assets)).toBeNull()
  for (const id of [null, 6, 7]) expect(chaseMusicProblem(choice('track', null, id), playlists, assets)).toBe('none')
})
