import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { FakeBufferSource, levelBetween } from './testing/fake-audio-context'
import { FakeLibrary } from './testing/fake-media'
import { FakePools } from './testing/fake-pools'
import { loadAudio, settle, unloadAudio } from './testing/load-audio'
import type { LoadedAudio } from './testing/load-audio'
import { defaultBoutEffect } from '../shared/psychological'
import { FULL_VOLUMES, NOTHING_MUTED } from '../state/submix-rules'

let audio: LoadedAudio
let library: FakeLibrary
let pools: FakePools
let bouts: typeof import('./BoutSounds').BoutSounds
let music: typeof import('./BoutMusic').BoutMusic
let player: typeof import('./AssetPlayer').AssetPlayer
let submix: typeof import('./Submix').Submix
let stingers: typeof import('./StingerPools').StingerPools

/** The soundtrack of the table. */
const TRACK = 90

beforeEach(async () => {
  audio = await loadAudio()
  stingers = (await import('./StingerPools')).StingerPools
  library = new FakeLibrary(audio.ctx)
  pools = new FakePools(library, stingers)
  bouts = (await import('./BoutSounds')).BoutSounds
  music = (await import('./BoutMusic')).BoutMusic
  player = (await import('./AssetPlayer')).AssetPlayer
  submix = (await import('./Submix')).Submix
  stingers.random = () => 0
  vi.spyOn(console, 'warn').mockImplementation(() => {})
})
afterEach(() => {
  vi.restoreAllMocks()
  unloadAudio()
})

const sourceOf = (seconds: number) => [...audio.ctx.sources].find((node): node is FakeBufferSource =>
  node instanceof FakeBufferSource && Math.abs((node.buffer?.duration ?? 0) - seconds) < 0.001)
/** How loud a file of this length reaches the table. Null when it does not play. */
const heard = (seconds: number) => {
  const source = sourceOf(seconds)
  return source ? Number(levelBetween(source, audio.bus.masterOutput).toFixed(3)) : null
}
async function pass(seconds: number): Promise<void> {
  await settle()
  audio.advance(seconds)
  await settle()
}
async function playSoundtrack(): Promise<void> {
  pools.addMusic('mania', TRACK, 90)
  // Only in the library
  pools.music = pools.music.filter(({ id }) => id !== TRACK)
  await pools.send()
  await player.startLoop(pools.assets.find(({ id }) => id === TRACK)!)
  await pass(1)
}

it('takes the place of the soundtrack, clean, and gives it back when the bout ends', async () => {
  pools.addMusic('amnesia', 1, 30, { volume: 0.5 })
  await playSoundtrack()
  expect(heard(90)).toBe(1)
  bouts.start(1, 'amnesia')
  await pass(3)
  expect(heard(30)).toBe(0.5)
  expect(heard(90)).toBe(0)
  expect(audio.cutoff('ambientBus')).toBe(20000)
  // The effects of the table are still under the bout
  expect(audio.level('sfxBus')).toBeCloseTo(defaultBoutEffect('amnesia').level, 4)
  expect(music.getPlaying()).toMatchObject({ kind: 'amnesia', asset: { id: 1 } })
  expect(player.getPlayingIds()).toEqual(new Set([TRACK]))

  bouts.end(1)
  await pass(4)
  expect(heard(30)).toBeNull()
  expect(heard(90)).toBe(1)
  expect(music.getPlaying()).toBeNull()
})

it('leaves a bout without a music as it was', async () => {
  pools.addMusic('amnesia', 1, 30, { enabled: false })
  await playSoundtrack()
  bouts.start(1, 'amnesia')
  await pass(3)
  expect(heard(30)).toBeNull()
  expect(heard(90)).toBeCloseTo(defaultBoutEffect('amnesia').level, 3)
  expect(audio.cutoff('ambientBus')).toBeCloseTo(defaultBoutEffect('amnesia').cutoff_hz)
})

it('draws one of the musics that are on, never the last one again', async () => {
  pools.addMusic('phobia', 1, 31)
  pools.addMusic('phobia', 2, 32)
  pools.addMusic('phobia', 3, 33, { enabled: false })
  await pools.send()
  const drawn = []
  for (let i = 0; i < 4; i++) {
    bouts.start(1, 'phobia')
    await pass(1)
    drawn.push(music.getPlaying()?.asset.id)
    bouts.end(1)
    await pass(4)
  }
  expect(drawn).toEqual([1, 2, 1, 2])
})

it('hears the newest of two bouts, and the older one goes on from where it was', async () => {
  pools.addMusic('phobia', 1, 31)
  pools.addMusic('mania', 2, 32)
  await playSoundtrack()
  bouts.start(1, 'phobia')
  await pass(5)
  bouts.start(2, 'mania')
  await pass(3)
  expect([heard(31), heard(32), heard(90)]).toEqual([null, 1, 0])
  // One without a music leaves the one of the other
  bouts.start(3, 'faint')
  await pass(3)
  expect(heard(32)).toBe(1)
  bouts.end(2)
  await pass(3)
  expect([heard(31), heard(32), heard(90)]).toEqual([1, null, 0])
  expect(sourceOf(31)!.offset).toBeCloseTo(5, 0)
  bouts.end(1)
  await pass(4)
  expect(heard(31)).toBeNull()
  expect(heard(90)).toBeCloseTo(defaultBoutEffect('faint').level, 3)
})

it('gives its place to another when its file is broken, or to the soundtrack', async () => {
  pools.addMusic('phobia', 1, 31)
  pools.addMusic('phobia', 2, 32)
  library.files.delete(1)
  await playSoundtrack()
  bouts.start(1, 'phobia')
  await pass(3)
  expect(heard(32)).toBe(1)
  bouts.end(1)
  await pass(4)
  library.files.delete(2)
  bouts.start(1, 'phobia')
  await pass(3)
  expect(music.getPlaying()).toBeNull()
  expect(heard(90)).toBeCloseTo(defaultBoutEffect('phobia').level, 3)
})

describe('while it plays', () => {
  beforeEach(async () => {
    pools.addMusic('phobia', 1, 31)
    await playSoundtrack()
    bouts.start(1, 'phobia')
    await pass(3)
  })

  it('follows its volume, the volume of the music and the mute', async () => {
    pools.music = pools.music.map((track) => ({ ...track, volume: 0.4 }))
    await pools.send()
    await pass(0.2)
    expect(heard(31)).toBe(0.4)
    submix.apply({ volumes: FULL_VOLUMES, muted: NOTHING_MUTED, dialogueMode: false })
    submix.apply({ volumes: { ...FULL_VOLUMES, music: 0.5 }, muted: NOTHING_MUTED, dialogueMode: false })
    await pass(0.2)
    expect(heard(31)).toBe(0.2)
    submix.apply({ volumes: FULL_VOLUMES, muted: { ...NOTHING_MUTED, music: true }, dialogueMode: false })
    await pass(0.5)
    expect(heard(31)).toBe(0)
  })

  it('gives the soundtrack back when the Keeper stops it, and the bout goes on', async () => {
    music.stop()
    await pass(2)
    expect(heard(31)).toBeNull()
    expect(heard(90)).toBeCloseTo(defaultBoutEffect('phobia').level, 3)
    // The next bout has its music
    bouts.start(1, 'phobia')
    await pass(3)
    expect(heard(31)).toBe(1)
  })

  it('leaves with its file', async () => {
    pools.music = []
    await pools.send()
    await pass(2)
    expect(heard(31)).toBeNull()
    expect(music.getPlaying()).toBeNull()
  })

  it('is silenced by "Parar tudo", with everything else', async () => {
    player.stopAll()
    await pass(1)
    expect([heard(31), heard(90)]).toEqual([null, null])
    expect(audio.level('ambientBus')).toBe(1)
  })
})

it('never plays when the bout is over before the file is read', async () => {
  pools.addMusic('phobia', 1, 31)
  await playSoundtrack()
  bouts.start(1, 'phobia')
  bouts.end(1, { isCut: true })
  await pass(3)
  expect([heard(31), heard(90)]).toEqual([null, 1])
})
