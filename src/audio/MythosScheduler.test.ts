import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { loadAudio, unloadAudio } from './testing/load-audio'
import type { LoadedAudio } from './testing/load-audio'
import { FakeBufferSource, levelBetween, pathsBetween } from './testing/fake-audio-context'
import { FakeLibrary } from './testing/fake-media'
import type { FakeSource } from './testing/fake-audio-context'
import type { MythosLevel } from '../shared/types/audio.types'
import type { Asset } from '../shared/types/investigation.types'
import { NEW_ASSET } from '../shared/testing/new-asset'

let audio: LoadedAudio
let scheduler: typeof import('./MythosScheduler').MythosScheduler

beforeEach(async () => {
  audio = await loadAudio()
  scheduler = (await import('./MythosScheduler')).MythosScheduler
})
afterEach(unloadAudio)

const setLevel = (level: MythosLevel) => scheduler.apply({ level, isVacuum: false })
/** A source that has been playing since the layer started, and its volume in the bus. */
const volumeOf = (source: FakeSource) => levelBetween(source, audio.bus.sfxBus)

describe('layers', () => {
  it('has nothing at level 1, the drone at 2, and other layers in its place at 3', () => {
    setLevel(1)
    expect(audio.playingOn('sfxBus')).toEqual([])
    setLevel(2)
    audio.advance(3)
    const drone = audio.playingOn('sfxBus')
    expect(drone.length).toBeGreaterThan(0)
    setLevel(3)
    audio.advance(3)
    audio.advance(0.5)
    const encounter = audio.playingOn('sfxBus')
    expect(encounter.length).toBeGreaterThan(0)
    expect(encounter.filter((source) => drone.includes(source))).toEqual([])
  })

  it('takes 3 seconds to go away, and then stops every source', () => {
    setLevel(3)
    audio.advance(4)
    const drone = audio.playingOn('sfxBus')[0]
    const full = volumeOf(drone)
    setLevel(1)
    audio.advance(1.5)
    expect(volumeOf(drone)).toBeCloseTo(full / 2, 2)
    audio.advance(1.4)
    expect(audio.playingOn('sfxBus').length).toBeGreaterThan(0)
    audio.advance(0.2)
    expect(audio.playingOn('sfxBus')).toEqual([])
  })

  it('goes back up from the middle of the echo, without starting again nor dying at the old time', () => {
    setLevel(2)
    audio.advance(4)
    const drone = audio.playingOn('sfxBus')
    const full = volumeOf(drone[0])
    setLevel(1)
    audio.advance(2.4)
    const faint = volumeOf(drone[0])
    expect(faint).toBeLessThan(full * 0.3)

    setLevel(2)
    audio.advance(0.025)
    expect(volumeOf(drone[0])).toBeCloseTo(faint, 2)
    audio.advance(2)
    expect(volumeOf(drone[0])).toBeCloseTo(full)
    audio.advance(80)
    expect(audio.playingOn('sfxBus')).toEqual(drone)
    expect(volumeOf(drone[0])).toBeCloseTo(full)
  })

  it('does not start the echo over when the level drops again', () => {
    setLevel(2)
    setLevel(3)
    audio.advance(4)
    const encounter = audio.playingOn('sfxBus')
    const layer = pathsBetween(encounter[0], audio.bus.sfxBus)[0].at(-3)!
    setLevel(2)
    audio.advance(2)
    // Without the beats of the heart, that go on during the echo
    const drone = audio.playingOn('sfxBus').filter((source) => !encounter.includes(source) && !Number.isFinite(source.endsAt))
    setLevel(1)
    audio.advance(0.7)
    expect(levelBetween(layer, audio.bus.sfxBus)).toBeCloseTo(0.1, 2)
    audio.advance(0.4)
    // The encounter is over, and the drone only began to fall with the second drop
    expect(audio.playingOn('sfxBus')).toEqual(drone)
    audio.advance(2)
    expect(audio.playingOn('sfxBus')).toEqual([])
  })

  it('starts again after the echo is over', () => {
    setLevel(2)
    setLevel(1)
    audio.advance(80)
    setLevel(2)
    audio.advance(3)
    expect(volumeOf(audio.playingOn('sfxBus')[0])).toBeGreaterThan(0)
  })
})

describe('only the layers of the level survive', () => {
  type Step = MythosLevel | 'vacuum'
  const STEPS: Step[] = [1, 2, 3, 'vacuum']
  const go = (step: Step) =>
    scheduler.apply(step === 'vacuum' ? { level: 3, isVacuum: true } : { level: step, isVacuum: false })
  /** The layers with a source alive. Each one has its own volume node, the last before the one they share. */
  const layers = () => new Set(audio.playingOn('sfxBus').map((source) => pathsBetween(source, audio.bus.sfxBus)[0].at(-3)))
  const COUNT: Record<Step, number> = { 1: 0, 2: 1, 3: 2, vacuum: 0 }
  const hums = () => new Set(audio.playingOn('voiceBus').map((source) => pathsBetween(source, audio.bus.voiceBus)[0].at(-2))).size

  const expectOnly = (step: Step, path: string) => {
    expect(layers().size, path).toBe(COUNT[step])
    for (const layer of layers()) expect(levelBetween(layer!, audio.bus.sfxBus), path).toBeCloseTo(1)
    expect(hums(), path).toBe(step === 'vacuum' ? 1 : 0)
  }

  it('along the way of a session', () => {
    for (const step of [1, 2, 3, 2, 1, 3, 'vacuum', 1, 2, 1] as Step[]) {
      go(step)
      audio.advance(3.2)
      expectOnly(step, `at ${step}`)
    }
  })

  it('for every path of four steps, changing in less than 150 ms', { timeout: 20_000 }, () => {
    for (const a of STEPS) for (const b of STEPS) for (const c of STEPS) for (const d of STEPS) {
      for (const step of [a, b, c, d]) {
        go(step)
        audio.advance(0.1)
      }
      audio.advance(3.2)
      expectOnly(d, [a, b, c, d].join(' > '))
    }
  })

  it('does not bring the old level back when the vacuum ends at a lower one', () => {
    setLevel(3)
    audio.advance(3)
    scheduler.apply({ level: 3, isVacuum: true })
    audio.advance(0.1)
    expect(audio.playingOn('sfxBus')).toEqual([])
    setLevel(1)
    audio.advance(0.2)
    expect(audio.playingOn('sfxBus')).toEqual([])
  })
})

describe('vacuum', () => {
  const levels = () => (['ambientBus', 'sfxBus', 'madnessBus', 'voiceBus'] as const).map(audio.level)

  it('cuts everything but the voice at once, leaves a hum, and gives it back', () => {
    scheduler.apply({ level: 2, isVacuum: true })
    audio.advance(0.05)
    expect(levels()).toEqual([0, 0, 0, 1])
    expect(audio.playingOn('voiceBus').length).toBeGreaterThan(0)

    scheduler.apply({ level: 2, isVacuum: false })
    audio.advance(2)
    expect(levels()).toEqual([1, 1, 1, 1])
    expect(audio.playingOn('voiceBus')).toEqual([])
    expect(audio.playingOn('sfxBus').length).toBeGreaterThan(0)
  })

  it('cuts recorded lines too, even one fired during it, but not what goes straight to the voice bus', async () => {
    const library = new FakeLibrary(audio.ctx)
    const { AssetPlayer } = await import('./AssetPlayer')
    const line = (id: number): Asset => {
      library.files.set(id, { duration: 60 })
      return {
  ...NEW_ASSET,
        id, type: 'voice', title: `Line ${id}`, file_path: 'x', spotify_uri: null, volume: 1,
        start_ms: 0, end_ms: null, bpm: null, key: null, tags: [], missing_flag: 0, file_size: null, credit: null
      }
    }
    const lines = () => [...audio.ctx.sources]
      .filter((source) => source instanceof FakeBufferSource && source.buffer?.duration === 60)
      .map((source) => levelBetween(source, audio.bus.masterOutput))

    await AssetPlayer.fire(line(1))
    expect(lines()).toEqual([1])
    scheduler.apply({ level: 1, isVacuum: true })
    audio.advance(0.05)
    await AssetPlayer.fire(line(2))
    audio.advance(1)
    expect(lines()).toEqual([0, 0])
    // The way of the live microphone and of the hum
    expect(audio.level('voiceBus')).toBe(1)

    scheduler.apply({ level: 1, isVacuum: false })
    audio.advance(2.1)
    expect(lines()).toEqual([1, 1])
  })

  it('cuts again in the middle of the way back, with a single hum', () => {
    scheduler.apply({ level: 1, isVacuum: true })
    audio.advance(1)
    const hum = audio.playingOn('voiceBus').length
    scheduler.apply({ level: 1, isVacuum: false })
    audio.advance(1)
    expect(audio.level('ambientBus')).toBeCloseTo(0.5)
    scheduler.apply({ level: 1, isVacuum: true })
    audio.advance(0.05)
    expect(audio.level('ambientBus')).toBe(0)
    audio.advance(5)
    expect(levels()).toEqual([0, 0, 0, 1])
    expect(audio.playingOn('voiceBus')).toHaveLength(hum)
  })
})

it('gives everything back when it is suspended in a vacuum or in an echo', () => {
  setLevel(3)
  audio.advance(3)
  scheduler.apply({ level: 1, isVacuum: true })
  audio.advance(10)
  scheduler.suspend()
  audio.advance(3)
  for (const bus of ['ambientBus', 'sfxBus', 'madnessBus', 'voiceBus'] as const) {
    expect(audio.level(bus)).toBe(1)
    expect(audio.playingOn(bus)).toEqual([])
  }
})

describe('under a scene that has its own music for the levels', () => {
  const heard = () => audio.playingOn('sfxBus').length

  it('fades the layers of levels II and III in 3 s, and brings them back', () => {
    for (const level of [2, 3] as const) {
      setLevel(level)
      audio.advance(4)
      const [source] = audio.playingOn('sfxBus')
      const full = volumeOf(source)
      scheduler.setReplaced(true)
      audio.advance(1.5)
      expect(volumeOf(source)).toBeCloseTo(full / 2, 2)
      audio.advance(1.6)
      expect(heard()).toBe(0)
      scheduler.setReplaced(false)
      audio.advance(0.5)
      expect(heard()).toBeGreaterThan(0)
    }
  })

  it('stays silent when the level changes, and keeps the vacuum with its hum', () => {
    scheduler.setReplaced(true)
    setLevel(3)
    audio.advance(4)
    expect(heard()).toBe(0)
    scheduler.apply({ level: 3, isVacuum: true })
    audio.advance(0.1)
    expect(audio.level('ambientBus')).toBe(0)
    expect(audio.playingOn('voiceBus').length).toBeGreaterThan(0)
    // The end of the scene in the middle of the vacuum brings nothing before its end
    scheduler.setReplaced(false)
    audio.advance(1)
    expect(heard()).toBe(0)
    setLevel(2)
    audio.advance(3)
    expect(audio.level('ambientBus')).toBe(1)
    expect(heard()).toBeGreaterThan(0)
  })

  it('plays nothing outside the session', () => {
    scheduler.setReplaced(true)
    scheduler.setReplaced(false)
    audio.advance(1)
    expect(heard()).toBe(0)
  })
})
