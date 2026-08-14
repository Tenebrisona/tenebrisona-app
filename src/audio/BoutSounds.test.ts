import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { levelBetween } from './testing/fake-audio-context'
import { FakeLibrary } from './testing/fake-media'
import { FakePools, filesAmong } from './testing/fake-pools'
import { loadAudio, settle, unloadAudio } from './testing/load-audio'
import type { LoadedAudio } from './testing/load-audio'
import { defaultBoutEffect } from '../shared/psychological'
import { BOUT_KINDS } from '../shared/types/sanity.types'
import type { BoutKind } from '../shared/types/sanity.types'

let audio: LoadedAudio
let pools: FakePools
let stingers: typeof import('./StingerPools').StingerPools
let bouts: typeof import('./BoutSounds').BoutSounds
/** Timers that the app keeps when nothing happens. */
let idleTimers: number

beforeEach(async () => {
  audio = await loadAudio()
  stingers = (await import('./StingerPools')).StingerPools
  pools = new FakePools(new FakeLibrary(audio.ctx), stingers)
  bouts = (await import('./BoutSounds')).BoutSounds
  vi.spyOn(console, 'warn').mockImplementation(() => {})
  idleTimers = vi.getTimerCount()
})
afterEach(() => {
  vi.restoreAllMocks()
  unloadAudio()
})

const heard = () => audio.playingOn('madnessBus').length
const files = () => filesAmong(audio.playingOn('madnessBus'))
const mix = () => ({ ambient: audio.level('ambientBus'), sfx: audio.level('sfxBus'), cutoff: audio.cutoff('ambientBus') })
const CLEAN = { ambient: 1, sfx: 1, cutoff: 20000 }
function expectNothingLeft(): void {
  expect(mix()).toEqual(CLEAN)
  expect(heard()).toBe(0)
  expect(vi.getTimerCount()).toBe(idleTimers)
}
const deformed = (kind: BoutKind) => {
  const { level, cutoff_hz, distortion } = defaultBoutEffect(kind)
  return { ambient: level * (1 - distortion + distortion * 0.5 * 6), sfx: level, cutoff: cutoff_hz }
}
function expectDeformed(kind: BoutKind): void {
  const { ambient, sfx, cutoff } = mix()
  const expected = deformed(kind)
  expect(ambient, kind).toBeCloseTo(expected.ambient, 4)
  expect(sfx, kind).toBeCloseTo(expected.sfx, 4)
  expect(cutoff, kind).toBeCloseTo(expected.cutoff)
}
/** Every sting that starts in some seconds: when, and how long its file is. */
function record(seconds: number) {
  const found: { at: number; file: number }[] = []
  const known = new Set(files())
  let most = 0
  for (let i = 0; i < seconds * 10; i++) {
    audio.advance(0.1)
    const now = files()
    most = Math.max(most, now.length)
    for (const source of now) {
      if (known.has(source)) continue
      known.add(source)
      found.push({ at: source.startedAt!, file: source.buffer!.duration })
    }
  }
  return { stings: found, most }
}

it.each(BOUT_KINDS)('%s lasts until it is ended, and its sound comes and goes', (kind) => {
  bouts.start(1, kind)
  audio.advance(0.5)
  expect(heard()).toBeGreaterThan(0)
  expectDeformed(kind)
  let [silent, sounding] = [0, 0]
  // Far past the 26 seconds of before
  for (let i = 0; i < 140; i++) {
    audio.advance(0.5)
    if (heard() > 0) sounding++
    else silent++
  }
  expectDeformed(kind)
  expect(sounding).toBeGreaterThan(20)
  expect(silent).toBeGreaterThan(30)
  bouts.end(1)
  audio.advance(4)
  expectNothingLeft()
})

describe('the deformation', () => {
  it('follows the newest bout, and goes back to the older one when it ends', () => {
    bouts.start(1, 'phobia')
    bouts.start(2, 'paranoia')
    audio.advance(1)
    expectDeformed('paranoia')
    bouts.end(2)
    audio.advance(4)
    expectDeformed('phobia')
    bouts.start(3, 'mania')
    bouts.end(1)
    audio.advance(4)
    expectDeformed('mania')
    bouts.end(3)
    audio.advance(4)
    expectNothingLeft()
  })

  it('changes while the Keeper moves its controls', async () => {
    bouts.start(1, 'phobia')
    audio.advance(1)
    await pools.setBout('phobia', { level: 0.7, cutoff_hz: 3000 })
    audio.advance(0.2)
    expect(mix()).toMatchObject({ sfx: 0.7, cutoff: 3000 })
    await pools.setBout('faint', { level: 0 })
    audio.advance(0.2)
    expect(mix().sfx).toBeCloseTo(0.7)
  })
})

describe('the stings', () => {
  it('open the bout, then come between the two ends of the interval, never the same twice in a row', async () => {
    for (const id of [1, 2, 3]) pools.add('faint', id, id / 2)
    await pools.setBout('faint', { min_interval_s: 5, max_interval_s: 9 })
    bouts.start(1, 'faint')
    expect(files()).toHaveLength(1)
    const opening = files()[0].buffer!.duration
    const { stings } = record(200)
    const all = [{ at: 0, file: opening }, ...stings]
    expect(stings.length).toBeGreaterThan(200 / 9 - 2)
    all.slice(1).forEach(({ at, file }, i) => {
      expect(at - all[i].at).toBeGreaterThanOrEqual(5 - 0.03)
      expect(at - all[i].at).toBeLessThanOrEqual(9 + 0.05)
      expect(file).not.toBe(all[i].file)
    })
    // Each shuffle has every file once
    for (let i = 0; i + 3 <= all.length; i += 3) expect(new Set(all.slice(i, i + 3).map(({ file }) => file)).size).toBe(3)
  })

  it('obey the draw that they are given, and a new interval at once', async () => {
    pools.add('faint', 1, 1)
    stingers.random = () => 0
    await pools.send()
    bouts.start(1, 'faint')
    // The least of 12 to 30
    expect(record(30).stings.map(({ at }) => Math.round(at))).toEqual([12, 24])
    await pools.setBout('faint', { min_interval_s: 5, max_interval_s: 5 })
    expect(record(6).stings.map(({ at }) => Math.round(at))).toEqual([35])
  })

  it('are at most two for the whole table, with some air between them', async () => {
    BOUT_KINDS.slice(0, 5).forEach((kind, i) => pools.add(kind, i + 1, 10 + i))
    for (const kind of BOUT_KINDS) await pools.setBout(kind, { min_interval_s: 5, max_interval_s: 5 })
    BOUT_KINDS.slice(0, 5).forEach((kind, i) => bouts.start(i, kind))
    audio.advance(0.5)
    // Every opening is heard, over the oldest ones
    expect(files().map(({ buffer }) => buffer!.duration)).toEqual([13, 14])
    const { stings, most } = record(90)
    expect(most).toBe(2)
    expect(new Set(stings.map(({ file }) => file)).size).toBe(5)
    stings.slice(1).forEach(({ at }, i) => expect(at - stings[i].at).toBeGreaterThanOrEqual(3 - 0.03))
  })

  it('skip a file that is off or broken, and use the sound of the app when none is left', async () => {
    pools.add('faint', 1, 1)
    pools.add('faint', 2, 2, { enabled: false })
    pools.add('faint', 4, 4, { asset: { missing_flag: 1 } })
    pools.add('faint', 5, 700)
    await pools.setBout('faint', { min_interval_s: 5, max_interval_s: 5 })
    bouts.start(1, 'faint')
    expect(new Set(record(60).stings.map(({ file }) => file))).toEqual(new Set([1]))
    await pools.change(1, { enabled: false })
    audio.advance(2)
    let synths = 0
    for (let i = 0; i < 100; i++) {
      audio.advance(0.1)
      synths = Math.max(synths, heard())
    }
    expect(files()).toEqual([])
    expect(synths).toBeGreaterThan(0)
  })

  it('end a long file, and follow the volume of a playing one up to a limit', async () => {
    pools.add('faint', 1, 60, { volume: 0.5, asset: { volume: 0.8 } })
    await pools.send()
    bouts.start(1, 'faint')
    audio.advance(1)
    const [file] = files()
    const level = () => levelBetween(file, audio.bus.madnessBus)
    expect(level()).toBeCloseTo(0.4)
    pools.assets = pools.assets.map((asset) => ({ ...asset, volume: 2 }))
    await pools.change(1, { volume: 2 })
    audio.advance(0.1)
    expect(level()).toBeCloseTo(2)
    audio.advance(29)
    expect(files()).not.toContain(file)
  })
})

describe('silence', () => {
  it('comes at once when the bout never happened', () => {
    bouts.start(1, 'violence')
    audio.advance(2)
    bouts.end(1, { isCut: true })
    audio.advance(0.05)
    expect(heard()).toBe(0)
    expect(mix()).toEqual(CLEAN)
    audio.advance(2)
    expectNothingLeft()
  })

  it('is for good with "Parar tudo", until another bout', async () => {
    bouts.start(1, 'violence')
    bouts.start(2, 'phobia')
    audio.advance(2)
    const { AssetPlayer } = await import('./AssetPlayer')
    AssetPlayer.stopAll()
    audio.advance(0.05)
    expect(heard()).toBe(0)
    audio.advance(2)
    expectNothingLeft()
    audio.advance(90)
    expectNothingLeft()
    bouts.start(3, 'faint')
    audio.advance(1)
    expect(heard()).toBeGreaterThan(0)
  })

  it('has no sting during the vacuum, and they come back after it', async () => {
    pools.add('faint', 1, 1)
    await pools.setBout('faint', { min_interval_s: 5, max_interval_s: 5 })
    bouts.start(1, 'faint')
    bouts.hold(true)
    audio.advance(0.1)
    expect(record(30).stings).toEqual([])
    // One that begins inside it has no blow
    bouts.start(2, 'faint')
    expect(files()).toEqual([])
    expectDeformed('faint')
    bouts.hold(false)
    expect(record(12).stings.length).toBeGreaterThanOrEqual(2)
  })

  it('leaves no timer and no source after the session, in the middle of anything', async () => {
    pools.add('faint', 1, 20)
    await pools.setBout('faint', { min_interval_s: 5, max_interval_s: 5 })
    for (const seconds of [0, 0.3, 4.99, 7]) {
      bouts.start(1, 'faint')
      bouts.start(2, 'mania')
      audio.advance(seconds)
      bouts.suspend()
      await settle()
      audio.advance(2)
      expectNothingLeft()
    }
  })
})
