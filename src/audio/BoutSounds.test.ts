import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { FakeEars, levelBetween, pathsBetween } from './testing/fake-audio-context'
import { FakeLibrary } from './testing/fake-media'
import { FakePools, filesAmong } from './testing/fake-pools'
import { loadAudio, settle, unloadAudio } from './testing/load-audio'
import type { LoadedAudio } from './testing/load-audio'
import { appStingerUrl } from '../shared/local-audio'
import { boutMotion, defaultBoutEffect } from '../shared/psychological'
import { BOUT_KINDS } from '../shared/types/sanity.types'
import type { BoutKind } from '../shared/types/sanity.types'
import { WHISPER_OFF } from '../shared/types/whisper.types'
import type { WhisperCue, WhisperReceipt } from '../shared/types/whisper.types'

let audio: LoadedAudio
let library: FakeLibrary
let pools: FakePools
let stingers: typeof import('./StingerPools').StingerPools
let bouts: typeof import('./BoutSounds').BoutSounds
/** Timers that the app keeps when nothing happens. */
let idleTimers: number

beforeEach(async () => {
  audio = await loadAudio()
  stingers = (await import('./StingerPools')).StingerPools
  library = new FakeLibrary(audio.ctx)
  pools = new FakePools(library, stingers)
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
    await pools.setBout('faint', { min_interval_s: 5, max_interval_s: 9, first_wait_s: 6, rhythm: 'steady' })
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
    // After the opening, each shuffle has every file once
    for (let i = 0; i + 3 <= stings.length; i += 3) expect(new Set(stings.slice(i, i + 3).map(({ file }) => file)).size).toBe(3)
  })

  it('obey the draw that they are given, and a new interval at once', async () => {
    pools.add('faint', 1, 1)
    stingers.random = () => 0
    await pools.setBout('faint', { min_interval_s: 12, max_interval_s: 30, first_wait_s: 12, rhythm: 'steady' })
    bouts.start(1, 'faint')
    // The least of 12 to 30
    expect(record(30).stings.map(({ at }) => Math.round(at))).toEqual([12, 24])
    await pools.setBout('faint', { min_interval_s: 5, max_interval_s: 5 })
    expect(record(6).stings.map(({ at }) => Math.round(at))).toEqual([35])
  })

  it('open a faint with one fall, and only what comes after it is heard again', async () => {
    pools.add('faint', 1, 1, { moment: 'opening' })
    pools.add('faint', 2, 2, { moment: 'after' })
    pools.add('faint', 3, 4, { moment: 'after' })
    await pools.setBout('faint', { min_interval_s: 5, max_interval_s: 5, first_wait_s: 4 })
    bouts.start(1, 'faint')
    expect(files().map(({ buffer }) => buffer!.duration)).toEqual([1])
    const { stings } = record(60)
    expect(stings[0].at).toBeCloseTo(4, 0)
    expect(new Set(stings.map(({ file }) => file))).toEqual(new Set([2, 4]))
    // Resumed, it does not fall either
    bouts.end(1, { isCut: true })
    bouts.start(1, 'faint', { isResumed: true })
    expect(new Set(record(30).stings.map(({ file }) => file))).toEqual(new Set([2, 4]))
  })

  it('never repeat the fall of the app, whatever the Keeper left out', async () => {
    const { nativeRecordingUrl } = await import('../shared/local-audio')
    for (const [id, duration] of [['faint_01', 1], ['faint_02', 2], ['faint_03', 4]] as const) library.recordings.set(appStingerUrl(id), { duration })
    library.recordings.set(nativeRecordingUrl('madness.faint_collapse'), { duration: 5 })
    const { NativeSounds } = await import('./NativeSounds')
    NativeSounds.setRecordings(['madness.faint_collapse'])
    stingers.setAppStingers(['faint_01', 'faint_02', 'faint_03'])
    for (let i = 0; i < 5; i++) await settle()
    bouts.start(1, 'faint')
    expect([1, 2, 5]).toContain(files()[0].buffer!.duration)
    const { stings } = record(120)
    expect(stings.length).toBeGreaterThan(3)
    expect(new Set(stings.map(({ file }) => file))).toEqual(new Set([4]))
  })

  it('come closer together in a bout that speeds up', async () => {
    pools.add('mania', 1, 1)
    // Otherwise a few long draws at the end hide the rhythm
    stingers.random = () => 0.5
    await pools.setBout('mania', { min_interval_s: 5, max_interval_s: 25, first_wait_s: 5, rhythm: 'rising' })
    bouts.start(1, 'mania')
    const { stings } = record(240)
    const waits = stings.slice(1).map(({ at }, i) => at - stings[i].at)
    const mean = (list: number[]) => list.reduce((sum, wait) => sum + wait, 0) / list.length
    expect(mean(waits.slice(0, 3))).toBeGreaterThan(mean(waits.slice(-3)) + 5)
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

describe('with a phone', () => {
  type Seat = { routingMode: 'private' | 'both' | 'table'; connectedCount?: number }
  let whispers: typeof import('../state/whisper.store')
  let sent: { investigatorId: number; cue: WhisperCue }[]
  let stopped: [number, string | undefined][]
  /** What the phone answers. By default it confirms with a new id. */
  let answer: () => Promise<WhisperReceipt>
  let lose: (loss: { investigatorId: number; cueId: string }) => void
  let unfollow: () => void

  beforeEach(async () => {
    sent = []
    stopped = []
    answer = async () => ({ cueId: `cue-${sent.length}` })
    vi.stubGlobal('window', {
      api: {
        getWhisperStatus: () => new Promise(() => {}),
        onWhisperStatus: () => () => {},
        onWhisperLost: (listener: typeof lose) => {
          lose = listener
          return () => {}
        },
        sendWhisper: (investigatorId: number, cue: WhisperCue) => {
          sent.push({ investigatorId, cue })
          return answer()
        },
        stopWhisper: async (investigatorId: number, cueId?: string) => void stopped.push([investigatorId, cueId])
      }
    })
    whispers = await import('../state/whisper.store')
    unfollow = whispers.followWhispers()
  })
  afterEach(() => unfollow())

  function seat(seats: Record<number, Seat>): void {
    whispers.useWhisperStore.setState({
      status: {
        ...WHISPER_OFF, state: 'on',
        seats: Object.entries(seats).map(([id, { routingMode, connectedCount = 1 }]) => ({
          investigatorId: Number(id), routingMode, connectedCount, isWeak: false, isPlaying: false, joinUrl: '', qrSvgMatrix: []
        }))
      }
    })
  }
  /** Answers by hand, for what happens in the middle. */
  function holdAnswer(): (cueId: string | null) => Promise<void> {
    let resolve: (receipt: { cueId: string | null }) => void = () => {}
    answer = () => new Promise((done) => { resolve = done })
    return async (cueId) => {
      resolve({ cueId })
      await settle()
    }
  }

  it('keeps a private sting away from the table, and deforms the soundtrack as always', async () => {
    seat({ 1: { routingMode: 'private' } })
    bouts.start(1, 'phobia')
    await settle()
    expect(sent).toEqual([{ investigatorId: 1, cue: { kind: 'bout', bout: 'phobia', seconds: 8, motion: boutMotion('phobia', 'auto'), draw: expect.any(Object) as object } }])
    for (let i = 0; i < 100; i++) {
      audio.advance(0.1)
      expect(heard()).toBe(0)
    }
    expectDeformed('phobia')
    bouts.end(1)
    audio.advance(4)
    expectNothingLeft()
  })

  it('goes to a player of the virtual tabletop without a room, and to the table when they leave', async () => {
    const online = { investigatorId: 1, isPlaying: false, routingMode: 'private' as const }
    const { useWhisperStore, isWhisperPlaying, listenerOf, stopEveryWhisper } = whispers
    useWhisperStore.setState({ status: { ...WHISPER_OFF, online: [online] } })
    bouts.start(1, 'phobia')
    await settle()
    expect(sent).toHaveLength(1)
    expect(heard()).toBe(0)
    useWhisperStore.setState({ status: { ...WHISPER_OFF, online: [{ ...online, isPlaying: true }] } })
    expect(heard()).toBe(0)
    expect(isWhisperPlaying(useWhisperStore.getState())).toBe(true)
    stopEveryWhisper()
    expect(stopped).toEqual([[1, undefined]])
    useWhisperStore.setState({ status: WHISPER_OFF })
    expect(heard()).toBeGreaterThan(0)

    // A phone of the same investigator goes first
    seat({ 1: { routingMode: 'both' } })
    useWhisperStore.setState(({ status }) => ({ status: { ...status, online: [online] } }))
    expect(listenerOf(useWhisperStore.getState(), 1)?.routingMode).toBe('both')
  })

  it('moves at the table as in the phone, unless the bout or the file says another thing', async () => {
    const ears = () => audio.ctx.nodes.filter((node) => node instanceof FakeEars && pathsBetween(node, audio.bus.madnessBus).length > 0) as FakeEars[]
    seat({ 1: { routingMode: 'both' } })
    await pools.setBout('phobia', { spatial_path: 'pass_behind' })
    bouts.start(1, 'phobia')
    await settle()
    const [{ cue }] = sent
    expect(cue).toMatchObject({ kind: 'bout', motion: { spatial_path: 'pass_behind' } })
    expect(ears()).toHaveLength(1)
    const side = Math.sign((cue as { draw: { pan: number } }).draw.pan) || 1
    expect(Math.sign(ears()[0].positionX.value)).toBe(side)
    audio.advance(7.5)
    expect(Math.sign(ears()[0].positionX.value)).toBe(-side)
    bouts.end(1)
    audio.advance(4)
    expect(ears()).toEqual([])

    await pools.setBout('phobia', { spatial_path: 'off' })
    bouts.start(1, 'phobia')
    await settle()
    expect(sent.at(-1)!.cue).toEqual({ kind: 'bout', bout: 'phobia', seconds: 8 })
    expect(ears()).toEqual([])
    bouts.end(1)

    pools.add('faint', 9, 2, { asset: { spatial_path: 'overhead' } })
    await pools.send()
    bouts.start(1, 'faint')
    await settle()
    expect(ears()).toHaveLength(1)
    expect(ears()[0].positionY.value).toBeGreaterThan(0)
  })

  it('goes the way of the file of its slot in both places, and never over the peak of a slot that must stay quiet', async () => {
    const { NativeSounds } = await import('./NativeSounds')
    const { BOUT_SLOTS } = await import('../shared/psychological')
    const { NEW_ASSET } = await import('../shared/testing/new-asset')
    library.files.set(50, { duration: 2 })
    NativeSounds.configure(
      [{ ...NativeSounds.config(BOUT_SLOTS.phobia), mode: 'custom', custom_asset_id: 50 }],
      [{ ...NEW_ASSET, id: 50, type: 'sfx', title: 'x', file_path: 'x', spatial_path: 'overhead' }]
    )
    await settle()
    seat({ 1: { routingMode: 'both' } })
    bouts.start(1, 'phobia')
    await settle()
    const cue = sent[0].cue as Extract<WhisperCue, { kind: 'bout' }>
    expect(cue.motion?.spatial_path).toBe('overhead')
    const connected = () => audio.ctx.nodes.filter((node) => node instanceof FakeEars && pathsBetween(node, audio.bus.madnessBus).length > 0) as FakeEars[]
    expect(connected()).toHaveLength(1)
    expect(Math.sign(connected()[0].positionX.value)).toBe(cue.draw!.pan < 0 ? -1 : 1)
    bouts.end(1)
    audio.advance(4)

    const loudest = () => Math.max(...audio.playingOn('madnessBus').map((source) => levelBetween(source, audio.bus.madnessBus)))
    await pools.setBout('psychosomatic_disability', { spatial_path: 'off' })
    bouts.start(1, 'psychosomatic_disability')
    await settle()
    audio.advance(1)
    const still = loudest()
    bouts.end(1)
    audio.advance(4)
    await pools.setBout('psychosomatic_disability', { spatial_path: 'orbit' })
    bouts.start(1, 'psychosomatic_disability')
    await settle()
    audio.advance(1)
    expect(loudest()).toBeLessThanOrEqual(still * 1.25)
  })

  it('plays in both places', async () => {
    seat({ 1: { routingMode: 'both' } })
    bouts.start(1, 'phobia')
    await settle()
    expect(sent).toHaveLength(1)
    expect(heard()).toBeGreaterThan(0)
    const sources = heard()
    lose({ investigatorId: 1, cueId: 'cue-1' })
    expect(heard()).toBe(sources)
  })

  it('stays at the table without a phone, or when the Keeper chose so', async () => {
    seat({ 1: { routingMode: 'private', connectedCount: 0 }, 2: { routingMode: 'table' } })
    bouts.start(1, 'phobia')
    bouts.start(2, 'faint')
    await settle()
    expect(sent).toEqual([])
    expect(heard()).toBeGreaterThan(0)
  })

  it('sends the file that was drawn, if the phone may have it, and nothing when all is off', async () => {
    pools.add('faint', 1, 2, { volume: 0.5, asset: { volume: 0.8 } })
    pools.add('mania', 2, 2, { asset: { type: 'music' } })
    await pools.send()
    seat({ 1: { routingMode: 'private' }, 2: { routingMode: 'private' }, 3: { routingMode: 'private' } })
    const { NativeSounds } = await import('./NativeSounds')
    const { BOUT_SLOTS } = await import('../shared/psychological')
    NativeSounds.configure([{ ...NativeSounds.config(BOUT_SLOTS.phobia), enabled: false }], [])
    bouts.start(1, 'faint')
    bouts.start(2, 'mania')
    bouts.start(3, 'phobia')
    await settle()
    expect(sent.map(({ cue }) => cue)).toEqual([{ kind: 'asset', assetId: 1, volume: 0.4, draw: expect.any(Object) as object }, {
      kind: 'bout', bout: 'mania', seconds: 8, motion: boutMotion('mania', 'auto'), draw: expect.any(Object) as object
    }])
    expect(heard()).toBe(0)
  })

  it('sends a sting of the app, with the draw that the table hears, and stops it with its bout', async () => {
    library.recordings.set(appStingerUrl('faint_02'), { duration: 5 })
    stingers.setAppStingers(['faint_02'])
    for (let i = 0; i < 3; i++) await settle()
    seat({ 1: { routingMode: 'private' } })
    // The slot has its turn too
    for (let i = 0; i < 2; i++) {
      bouts.start(1, 'faint')
      await settle()
      bouts.end(1)
    }
    const cue = sent.map(({ cue }) => cue).find(({ kind }) => kind === 'app_stinger')
    expect(cue).toEqual({
      kind: 'app_stinger', stingerId: 'faint_02', seconds: 8, volume: expect.any(Number) as number,
      draw: { pitch: expect.any(Number) as number, volume: expect.any(Number) as number, pan: expect.any(Number) as number }
    })
    expect(stopped).toHaveLength(2)
    expect(heard()).toBe(0)
  })

  it('stops a file in the phone where the table would have cut it', async () => {
    pools.add('faint', 1, 60)
    await pools.send()
    await pools.setBout('faint', { min_interval_s: 100, max_interval_s: 100 })
    seat({ 1: { routingMode: 'private' } })
    bouts.start(1, 'faint')
    await settle()
    audio.advance(29)
    expect(stopped).toEqual([])
    audio.advance(1.1)
    expect(stopped).toEqual([[1, 'cue-1']])
  })

  describe('falls back to the table', () => {
    beforeEach(async () => {
      pools.add('faint', 1, 7)
      await pools.setBout('faint', { min_interval_s: 100, max_interval_s: 100 })
      seat({ 1: { routingMode: 'private' } })
    })
    const durations = () => files().map(({ buffer }) => buffer!.duration)

    it('with the same sting, when nobody confirms', async () => {
      answer = async () => ({ cueId: null })
      bouts.start(1, 'faint')
      expect(durations()).toEqual([])
      await settle()
      expect(durations()).toEqual([7])
    })

    it('but not when the Keeper stops it before the phone answers', async () => {
      answer = async () => ({ cueId: null, wasStopped: true })
      bouts.start(1, 'faint')
      await settle()
      expect(durations()).toEqual([])
    })

    it('but not when the investigator is deleted', async () => {
      bouts.start(1, 'faint')
      await settle()
      seat({ 2: { routingMode: 'private' } })
      expect(durations()).toEqual([])
    })

    it('when it is lost in the middle, and only once', async () => {
      bouts.start(1, 'faint')
      await settle()
      audio.advance(1)
      lose({ investigatorId: 1, cueId: 'another' })
      expect(durations()).toEqual([])
      lose({ investigatorId: 1, cueId: 'cue-1' })
      seat({ 1: { routingMode: 'private', connectedCount: 0 } })
      expect(durations()).toEqual([7])
    })

    it('when it is lost before its confirmation is read', async () => {
      const confirm = holdAnswer()
      bouts.start(1, 'faint')
      lose({ investigatorId: 1, cueId: 'early' })
      await confirm('early')
      expect(durations()).toEqual([7])
    })

    it('when the last phone leaves, also before the answer', async () => {
      const confirm = holdAnswer()
      bouts.start(1, 'faint')
      seat({ 1: { routingMode: 'private', connectedCount: 0 } })
      expect(durations()).toEqual([7])
      await confirm('late')
      expect(durations()).toEqual([7])
      expect(stopped).toEqual([[1, 'late']])
    })

    it('but not after its end', async () => {
      bouts.start(1, 'faint')
      await settle()
      audio.advance(7.1)
      lose({ investigatorId: 1, cueId: 'cue-1' })
      seat({})
      expect(durations()).toEqual([])
    })
  })

  describe('goes silent there too', () => {
    const ways: [string, () => void | Promise<void>][] = [
      ['with the vacuum', () => bouts.hold(true)],
      ['at the end of the bout', () => bouts.end(1)],
      ['when the bout is undone', () => bouts.end(1, { isCut: true })],
      ['with "Parar tudo"', async () => (await import('./AssetPlayer')).AssetPlayer.stopAll()],
      ['when the session is left', () => bouts.suspend()]
    ]

    it.each(ways)('%s', async (_name, silence) => {
      seat({ 1: { routingMode: 'private' } })
      bouts.start(1, 'phobia')
      await settle()
      await silence()
      expect(stopped).toEqual([[1, 'cue-1']])
      lose({ investigatorId: 1, cueId: 'cue-1' })
      seat({})
      expect(heard()).toBe(0)
    })

    it.each(ways)('%s, even if the phone confirms later, or never', async (_name, silence) => {
      seat({ 1: { routingMode: 'private' } })
      for (const cueId of ['late', null]) {
        stopped = []
        const confirm = holdAnswer()
        bouts.hold(false)
        bouts.start(1, 'phobia')
        await silence()
        await confirm(cueId)
        expect(stopped).toEqual(cueId === null ? [] : [[1, cueId]])
        expect(heard()).toBe(0)
      }
    })
  })

  it('takes no turn of the table, and never has two stings in one phone', async () => {
    BOUT_KINDS.slice(0, 4).forEach((kind, i) => pools.add(kind, i + 1, 10 + i))
    for (const kind of BOUT_KINDS) await pools.setBout(kind, { min_interval_s: 5, max_interval_s: 5 })
    seat({ 1: { routingMode: 'private' }, 2: { routingMode: 'private' } })
    // The table is full with 3 and 4, and the private ones cut none of them
    for (const id of [3, 4, 1, 2]) bouts.start(id, BOUT_KINDS[id - 1])
    await settle()
    expect(files().map(({ buffer }) => buffer!.duration)).toEqual([12, 13])
    expect(sent).toHaveLength(2)
    const sentAt: Record<number, number[]> = { 1: [0], 2: [0] }
    for (let i = 0; i < 600; i++) {
      const before = sent.length
      audio.advance(0.1)
      await settle()
      for (const { investigatorId } of sent.slice(before)) sentAt[investigatorId].push(audio.ctx.currentTime)
    }
    for (const id of [1, 2]) {
      expect(sentAt[id].length).toBeGreaterThan(3)
      sentAt[id].slice(1).forEach((at, i) => expect(at - sentAt[id][i]).toBeGreaterThanOrEqual(9 + id - 0.2))
    }
  })
})
