import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { Asset } from '../shared/types/investigation.types'
import type { TrackEnd, TrackOptions } from './AssetPlayer'
import type { PlayablePlaylist } from './PlaylistPlayer'

/** Stands for the real player: each track is heard at once, and ends when the test says so. */
const { fake } = vi.hoisted(() => ({
  fake: {
    played: [] as string[],
    broken: new Set<string>(),
    /** Titles that open and wait to be heard. */
    slow: new Set<string>(),
    canFinish: true,
    on: [] as { id: number; title: string; onDone: (end: TrackEnd) => void; options: TrackOptions; hear: () => void }[],
    end(end: TrackEnd, id = fake.on[0]?.id) {
      const track = fake.on.find((one) => one.id === id)
      fake.on = fake.on.filter((one) => one !== track)
      track?.onDone(end)
    }
  }
}))
vi.mock('./AssetPlayer', () => {
  const stop = (id: number) => fake.end('stopped', id)
  return {
    AssetPlayer: {
      playTrack: ({ id, title }: Asset, onDone: (end: TrackEnd) => void, options: TrackOptions) => {
        if (fake.broken.has(title)) return Promise.reject(new Error('unreadable'))
        return new Promise<boolean>((resolve) => {
          const track = { id, title, onDone, options, hear: () => {
            fake.played.push(title)
            options.onHeard?.()
            if (options.after !== undefined && options.after !== id) stop(options.after)
            resolve(true)
          } }
          if (fake.on.some((one) => one.id === id)) stop(id)
          fake.on.push(track)
          if (!fake.slow.has(title)) track.hear()
        })
      },
      stopLoop: stop,
      cutLoop: stop,
      finishPass: () => fake.canFinish,
      setLoopGain: () => {}
    }
  }
})
const { PlaylistPlayer } = await import('./PlaylistPlayer')

const settle = () => new Promise((resolve) => setTimeout(resolve))
const tracksOf = (titles: string[]) =>
  titles.map((title, i) => ({ itemId: i + 1, asset: { id: i + 1, title, type: title.startsWith('voice') ? 'voice' : 'music' } as Asset }))
const playing = () => PlaylistPlayer.getState().playback?.asset.title ?? null
const onTrack = vi.fn()

let playlist: PlayablePlaylist
const play = async (titles: string[], mode: PlayablePlaylist['mode']) => {
  playlist = { id: 1, name: 'Noite', mode, crossfadeMs: 3000, tracks: tracksOf(titles) }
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
  fake.slow.clear()
  fake.on = []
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
  expect(fake.on).toEqual([])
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

describe('two tracks at once', () => {
  const heard = () => fake.on.map(({ title }) => title)
  /** The track that is heard gets near its end. */
  const approach = async () => {
    fake.on[0].options.onApproachingEnd!()
    await settle()
  }

  it('opens the next one before the end, and shows it only when it is heard', async () => {
    fake.slow.add('B')
    await play(['A', 'B'], 'loop')
    await approach()
    expect(heard()).toEqual(['A', 'B'])
    expect(fake.on[1].options).toMatchObject({ after: 1, isAtEnd: true, crossfadeMs: 3000 })
    expect(playing()).toBe('A')
    fake.on[1].hear()
    await settle()
    expect(heard()).toEqual(['B'])
    expect(playing()).toBe('B')
    expect(onTrack).toHaveBeenCalledTimes(2)
  })

  it('goes on when the first ends before the next one could open', async () => {
    fake.slow.add('B')
    await play(['A', 'B'], 'loop')
    await approach()
    await end()
    expect(playing()).toBe('B')
    fake.on[0].hear()
    await settle()
    expect(fake.played).toEqual(['A', 'B'])
  })

  it.each([['the playlist', () => PlaylistPlayer.stop()], ['the sound that is heard', () => fake.end('stopped', 1)]])('stops both with %s', async (_name, stop) => {
    fake.slow.add('B')
    await play(['A', 'B'], 'loop')
    await approach()
    stop()
    await settle()
    expect(heard()).toEqual([])
    expect(playing()).toBeNull()
  })

  it('skips a broken track while the first is still heard', async () => {
    fake.broken.add('B')
    await play(['A', 'B', 'C'], 'oneshot')
    await approach()
    expect(playing()).toBe('C')
    expect(PlaylistPlayer.getState().skipped).toBe('B')
  })

  it('lets the last one be heard to its end when what follows is broken', async () => {
    fake.broken.add('B')
    await play(['A', 'B'], 'oneshot')
    await approach()
    expect(playing()).toBe('A')
    await end()
    await settle()
    expect(playing()).toBeNull()
  })

  it('does not bring a line over the one that is heard when what comes before the line is broken', async () => {
    fake.broken.add('B')
    await play(['A', 'B', 'voice'], 'oneshot')
    await approach()
    expect(playing()).toBe('A')
    await end()
    await settle()
    expect(playing()).toBe('voice')
  })

  it('goes on overlapping, however many times it finds the same broken track', async () => {
    fake.broken.add('C')
    await play(['A', 'B', 'C'], 'loop')
    for (let turn = 0; turn < 10; turn++) await approach()
    expect(fake.played).toEqual(['A', 'B', 'A', 'B', 'A', 'B', 'A', 'B', 'A', 'B', 'A'])
  })

  it('does not overlap a line, nor the end of the playlist', async () => {
    await play(['A', 'voice'], 'oneshot')
    await approach()
    expect(heard()).toEqual(['A'])
    await end()
    expect(playing()).toBe('voice')
    await approach()
    expect(heard()).toEqual(['voice'])
  })

  it('keeps the track until the one asked for is heard, also from another playlist', async () => {
    fake.slow.add('B')
    await play(['A', 'B', 'C'], 'loop')
    PlaylistPlayer.next()
    expect(playing()).toBe('B')
    expect(heard()).toEqual(['A', 'B'])
    expect(fake.on[1].options).toMatchObject({ after: 1, isAtEnd: false })
    PlaylistPlayer.next()
    await settle()
    expect(heard()).toEqual(['C'])
    await play(['A'], 'loop')
    expect(heard()).toEqual(['A'])
  })

  it('brings the next one in at once when it was already on the way', async () => {
    fake.slow.add('B')
    await play(['A', 'B', 'C'], 'loop')
    await approach()
    PlaylistPlayer.next()
    expect(playing()).toBe('B')
    expect(fake.on.at(-1)!.options.isAtEnd).toBe(false)
  })
})

describe('a playlist of one track', () => {
  it('repeats it without opening it again, and learns of a second one', async () => {
    await play(['A'], 'loop')
    expect(fake.on[0].options.isEndless).toBe(true)
    PlaylistPlayer.refresh()
    playlist = { ...playlist, tracks: tracksOf(['A', 'B']) }
    PlaylistPlayer.refresh()
    await end()
    expect(playing()).toBe('B')
    expect(fake.on[0].options.isEndless).toBe(false)
  })

  it('ends when it only plays once, and a line starts again', async () => {
    await play(['A'], 'oneshot')
    expect(fake.on[0].options.isEndless).toBe(false)
    await play(['voice'], 'loop')
    expect(fake.on[0].options.isEndless).toBe(false)
  })
})

it('gives its track to another music', async () => {
  await play(['A', 'B'], 'loop')
  expect(PlaylistPlayer.release()).toBe(1)
  expect(playing()).toBeNull()
  expect(fake.on).toHaveLength(1)
})
