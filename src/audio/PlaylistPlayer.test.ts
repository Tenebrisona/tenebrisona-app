import { beforeEach, expect, it, vi } from 'vitest'
import type { Asset } from '../shared/types/investigation.types'
import type { TrackEnd } from './AssetPlayer'
import type { PlayablePlaylist } from './PlaylistPlayer'

/** Stands for the real player: each track ends when the test says so. */
const { fake } = vi.hoisted(() => ({
  fake: {
    played: [] as string[],
    broken: new Set<string>(),
    current: null as { id: number; onDone: (end: TrackEnd) => void } | null,
    end(end: TrackEnd) {
      const { current } = fake
      fake.current = null
      current?.onDone(end)
    }
  }
}))
vi.mock('./AssetPlayer', () => ({
  AssetPlayer: {
    playTrack: async ({ id, title }: Asset, onDone: (end: TrackEnd) => void) => {
      if (fake.broken.has(title)) throw new Error('unreadable')
      fake.played.push(title)
      fake.current = { id, onDone }
      return true
    },
    stopLoop: (id: number) => {
      if (fake.current?.id === id) fake.end('stopped')
    }
  }
}))
const { PlaylistPlayer } = await import('./PlaylistPlayer')

const settle = () => new Promise((resolve) => setTimeout(resolve))
const tracksOf = (titles: string[]) =>
  titles.map((title, i) => ({ itemId: i + 1, asset: { id: i + 1, title } as Asset }))
const playing = () => PlaylistPlayer.getState().playback?.asset.title ?? null
const onTrack = vi.fn()

let playlist: PlayablePlaylist
const play = async (titles: string[], mode: PlayablePlaylist['mode']) => {
  playlist = { id: 1, name: 'Noite', mode, tracks: tracksOf(titles) }
  PlaylistPlayer.play({ read: () => playlist, onTrack })
  await settle()
}
const end = async (reason: TrackEnd = 'ended') => {
  fake.end(reason)
  await settle()
}

beforeEach(() => {
  PlaylistPlayer.stop()
  fake.played = []
  fake.broken.clear()
  onTrack.mockClear()
  vi.spyOn(console, 'error').mockImplementation(() => {})
})

it('starts the next track when one ends, and starts again only in a loop', async () => {
  await play(['A', 'B'], 'loop')
  await end()
  await end()
  expect(fake.played).toEqual(['A', 'B', 'A'])
  expect(onTrack).toHaveBeenCalledTimes(3)
  await play(['A', 'B'], 'oneshot')
  await end()
  await end()
  expect(playing()).toBeNull()
})

it('stops with its sound, whoever stopped it', async () => {
  await play(['A', 'B'], 'loop')
  await end('stopped')
  expect(playing()).toBeNull()
  expect(fake.played).toEqual(['A'])
  PlaylistPlayer.next()
  expect(playing()).toBeNull()
})

it('goes to the next track on request, and stops for good', async () => {
  await play(['A', 'B', 'C'], 'oneshot')
  PlaylistPlayer.next()
  PlaylistPlayer.next()
  await settle()
  expect(playing()).toBe('C')
  PlaylistPlayer.stop()
  await settle()
  expect(playing()).toBeNull()
  expect(fake.current).toBeNull()
})

it('skips a file that does not play, and gives up when none does', async () => {
  fake.broken.add('B')
  await play(['A', 'B', 'C'], 'loop')
  await end()
  expect(playing()).toBe('C')
  expect(PlaylistPlayer.getState().skipped).toBe('B')
  fake.broken.add('A').add('C')
  await end()
  await settle()
  expect(playing()).toBeNull()
})

it('follows an edit from the next track on', async () => {
  await play(['A', 'B', 'C'], 'oneshot')
  playlist = { ...playlist, tracks: playlist.tracks.filter(({ asset }) => asset.title !== 'B') }
  await end()
  expect(playing()).toBe('C')
})
