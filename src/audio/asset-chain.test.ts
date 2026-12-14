import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { FakeBufferSource, FakeEars, FakeFilter, FakeGain, FakeNode, FakeSource, levelBetween, pathsBetween } from './testing/fake-audio-context'
import { loadAudio, unloadAudio } from './testing/load-audio'
import type { LoadedAudio } from './testing/load-audio'
import { DEFAULT_ASSET_SOUND } from '../shared/asset-sound'
import type { AssetSound } from '../shared/asset-sound'
import { SPATIAL_LIFT } from '../shared/spatial'

let audio: LoadedAudio
let module: typeof import('./asset-chain')
let from: FakeGain
let to: FakeGain
beforeEach(async () => {
  audio = await loadAudio()
  module = await import('./asset-chain')
  from = new FakeGain(audio.ctx)
  to = new FakeGain(audio.ctx)
})
afterEach(unloadAudio)

const sound = (changes: Partial<AssetSound> = {}): AssetSound => ({ ...DEFAULT_ASSET_SOUND, ...changes })
const open = (changes: Partial<AssetSound> = {}) =>
  new module.AssetChain(from as unknown as AudioNode, to as unknown as AudioNode, sound(changes))
const level = () => levelBetween(from, to)
const filters = () => pathsBetween(from, to).flat().filter((node) => node instanceof FakeFilter)
const panOf = () => pathsBetween(from, to).flat().map((node) => Reflect.get(node, 'pan') as { value: number } | undefined).find(Boolean)?.value

describe('numbers', () => {
  it('turns semitones and the draw into speed', () => {
    expect(module.speedOf(sound())).toBe(1)
    expect(module.speedOf(sound({ pitch_semitones: 12 }))).toBe(2)
    expect(module.speedOf(sound({ pitch_jitter_cents: 100 }), { ...module.NO_DRAW, pitch: 1 })).toBeCloseTo(2 ** (1 / 12))
    expect(module.speedOf(sound({ pitch_jitter_cents: 100 }), { ...module.NO_DRAW, pitch: -1 })).toBeCloseTo(2 ** (-1 / 12))
  })

  it('draws the volume both ways, and never over the top', () => {
    const asset = { volume: 0.5, volume_jitter_db: 6 }
    expect(module.volumeOf(asset, { ...module.NO_DRAW, volume: -1 })).toBeCloseTo(0.2506, 3)
    expect(module.volumeOf(asset, { ...module.NO_DRAW, volume: 1 })).toBeCloseTo(0.9976, 3)
    expect(module.volumeOf({ ...asset, volume: 0.8 }, { ...module.NO_DRAW, volume: 1 })).toBe(1)
  })

  it('draws the side around the one of the sound, and never past the speakers', () => {
    const sideOf = (changes: Partial<AssetSound>, pan: number) => module.placed(sound(changes), { ...module.NO_DRAW, pan }).pan
    expect(sideOf({ pan: 0.2, pan_jitter: 0.5 }, -1)).toBeCloseTo(-0.3)
    expect(sideOf({ pan: 0.2, pan_jitter: 0.5 }, 0.5)).toBeCloseTo(0.45)
    expect(sideOf({ pan: 0.8, pan_jitter: 1 }, 1)).toBe(1)
    expect(sideOf({ pan: 0.2 }, 1)).toBe(0.2)
  })

  it('counts the furthest side of the draw in the highest peak', () => {
    expect(module.highestLift(sound({ pan_jitter: 1 }))).toBeCloseTo(module.highestLift(sound({ pan: 1 })))
    expect(module.highestLift(sound())).toBe(1)
  })
})

describe('shape', () => {
  it('is only a cable for a sound that nobody changed', () => {
    const before = audio.ctx.nodes.length
    open()
    expect(audio.ctx.nodes.length).toBe(before)
    expect([...from.outputs]).toEqual([to])
  })

  it('filters, and gives back what the radio takes', () => {
    open({ filter_type: 'bandpass', filter_hz: 1200 })
    expect(filters().map(({ type, frequency }) => [type, frequency.value])).toEqual([['bandpass', 1200], ['bandpass', 1200]])
    expect(level()).toBe(2)
  })

  it('keeps the center of a panner as loud as no panner, with one channel too', () => {
    open({ pan: -1 })
    const panner = pathsBetween(from, to)[0].find((node) => 'pan' in node)
    expect(panner).toMatchObject({ channelCount: 2, channelCountMode: 'explicit' })
    expect(panOf()).toBe(-1)
    expect(level()).toBeCloseTo(2 ** -0.25)
  })

  it('crossfades from the cable to a filter while it plays, and leaves one way', () => {
    const chain = open()
    chain.update(sound({ filter_type: 'lowpass', filter_hz: 500 }))
    expect(from.outputs.has(to)).toBe(false)
    for (let i = 0; i < 6; i++) {
      expect(level()).toBeCloseTo(1, 5)
      audio.advance(0.01)
    }
    audio.advance(0.2)
    expect(pathsBetween(from, to)).toHaveLength(1)
    expect(filters().map(({ type }) => type)).toEqual(['lowpass'])
  })

  it('moves the same filter instead of making another', () => {
    const chain = open({ filter_type: 'lowpass', filter_hz: 500 })
    const [filter] = filters()
    chain.update(sound({ filter_type: 'lowpass', filter_hz: 2000 }))
    audio.advance(0.025)
    expect(filter.frequency.value).toBeCloseTo(1000, 0)
    audio.advance(0.1)
    expect(filters()).toEqual([filter])
    expect(filter.frequency.value).toBe(2000)
  })

  it('survives being closed in the middle of a change', () => {
    const chain = open()
    chain.update(sound({ pan: 0.5 }))
    chain.disconnect()
    chain.disconnect()
    audio.advance(1)
    expect(from.outputs.size).toBe(0)
  })
})

describe('fades', () => {
  const levelsAt = (times: number[]) => times.map((time) => {
    audio.advance(time - audio.ctx.currentTime)
    return Number(level().toFixed(2))
  })

  it('goes up, stays and goes down to the end', () => {
    open().setFades({ start: 0, end: 10, fadeIn: 2, fadeOut: 4 })
    expect(levelsAt([0.5, 1, 2, 5, 8, 9, 10])).toEqual([0.25, 0.5, 1, 1, 0.5, 0.25, 0])
  })

  it('makes fades longer than the sound meet in the middle', () => {
    open().setFades({ start: 0, end: 3, fadeIn: 30, fadeOut: 30 })
    expect(levelsAt([0.75, 1.5, 2.25, 3])).toEqual([0.5, 1, 0.5, 0])
  })

  it('waits in silence for a start in the future', () => {
    open().setFades({ start: 1, end: Infinity, fadeIn: 1, fadeOut: 5 })
    expect(levelsAt([0.5, 1, 1.5, 2, 60])).toEqual([0, 0, 0.5, 1, 1])
  })

  it('follows an end that moves, and comes back when there is none anymore', () => {
    const chain = open()
    chain.setFades({ start: 0, end: 4, fadeIn: 0, fadeOut: 2 })
    expect(levelsAt([3])).toEqual([0.5])
    chain.setFades({ start: 0, end: 10, fadeIn: 0, fadeOut: 2 })
    expect(levelsAt([3.1, 8, 9])).toEqual([1, 1, 0.5])
    chain.setFades({ start: 0, end: Infinity, fadeIn: 0, fadeOut: 2 })
    expect(levelsAt([9.1, 60])).toEqual([1, 1])
  })

  it('adds no node without a fade to make', () => {
    const before = audio.ctx.nodes.length
    open().setFades({ start: 0, end: Infinity, fadeIn: 0, fadeOut: 5 })
    expect(audio.ctx.nodes.length).toBe(before)
    expect(from.outputs.has(to as FakeNode)).toBe(true)
  })
})

it('counts the time of a sound whose speed changes on the way', async () => {
  const { SpeedClock } = await import('./SpeedClock')
  const rate = new FakeGain(audio.ctx).gain
  const clock = new SpeedClock(0, 1, 0)
  audio.advance(1)
  clock.change(rate as unknown as AudioParam, 2)
  expect(clock.positionAt(1)).toBeCloseTo(1)
  // The glide of 50 ms loses 25 ms of the new speed
  expect(clock.positionAt(2)).toBeCloseTo(1 + 2 - 0.025)
  const end = clock.timeOf(5)
  expect(clock.positionAt(end)).toBeCloseTo(5)
  audio.advance(0.02)
  const before = clock.positionAt(audio.ctx.currentTime)
  clock.change(rate as unknown as AudioParam, 0.5)
  expect(clock.positionAt(audio.ctx.currentTime)).toBeCloseTo(before)
  audio.advance(1)
  expect(rate.value).toBe(0.5)
})

describe('the stone room and the old machine', () => {
  const kinds = () => new Set(pathsBetween(from, to).flat().map((node) => node.constructor.name))
  const running = () => audio.ctx.nodes.filter((node) => node instanceof FakeSource && node.startedAt !== null && node.endsAt === Infinity).length
  let before: number
  beforeEach(() => {
    // The engine has its own
    before = running()
  })
  const playing = () => running() - before
  const rooms = () => pathsBetween(from, to).flat().filter((node) => Reflect.get(node, 'buffer') && !(node instanceof FakeSource))

  it('answers after the sound, from both sides, and takes the sound a little further', () => {
    open({ room_mix: 1 })
    const [room] = rooms()
    const answer = Reflect.get(room, 'buffer') as AudioBuffer
    expect(answer.numberOfChannels).toBe(2)
    expect(answer.duration).toBeCloseTo(module.roomTail(sound({ room_mix: 1 })), 2)
    const direct = pathsBetween(from, to).filter((path) => !path.includes(room)).flat().filter((node) => node instanceof FakeGain)
    expect(direct.reduce((level, { gain }) => level * gain.value, 1)).toBeCloseTo(0.4)
    expect(module.roomTail(sound())).toBe(0)
  })

  it('makes the answer of the stone only once', () => {
    open({ room_mix: 0.5 })
    open({ room_mix: 0.2 })
    expect(new Set(rooms().map((node) => Reflect.get(node, 'buffer') as unknown)).size).toBe(1)
  })

  it('passes the sound through a valve and a turntable, with the noise of the record behind it', () => {
    const chain = open({ vintage: 0.8 })
    expect([...kinds()]).toEqual(expect.arrayContaining(['FakeDelay', 'FakeShaper']))
    // The two turns of the turntable and the record
    expect(playing()).toBe(3)
    chain.disconnect()
    expect(playing()).toBe(0)
    expect(from.outputs.size).toBe(0)
  })

  it('fades the sound before the room, which still answers after it', () => {
    const chain = open({ room_mix: 1 })
    chain.setFades({ start: 0, end: 4, fadeIn: 0, fadeOut: 2 })
    const [room] = rooms()
    const before = () => levelBetween(from, room)
    const after = () => levelBetween(room, to)
    audio.advance(3)
    expect(before()).toBeCloseTo(0.5)
    expect(after()).toBe(1)
    audio.advance(1)
    expect(before()).toBeCloseTo(0)
    expect(after()).toBe(1)
  })

  it('silences only the echo when it is hushed: the sound has its own fade', () => {
    open({ room_mix: 1 }).hush(1)
    const [room] = rooms()
    const direct = pathsBetween(from, to).find((path) => !path.includes(room))!
    const gains = direct.filter((node) => node instanceof FakeGain).map(({ gain }) => gain.value)
    audio.advance(0.5)
    expect(levelBetween(room, to)).toBeCloseTo(0.5)
    expect(direct.filter((node) => node instanceof FakeGain).map(({ gain }) => gain.value)).toEqual(gains)
    audio.advance(0.5)
    expect(levelBetween(room, to)).toBe(0)
  })

  it('comes and goes in a crossfade while it plays, and stops what it started', () => {
    const chain = open()
    chain.update(sound({ vintage: 1, room_mix: 1 }))
    audio.advance(0.2)
    expect(playing()).toBe(3)
    const made = audio.ctx.nodes.length
    chain.update(sound({ vintage: 0.5, room_mix: 0.5 }))
    audio.advance(0.2)
    expect(audio.ctx.nodes.length).toBe(made)
    chain.update(sound({ filter_type: 'lowpass', filter_hz: 500 }))
    audio.advance(0.2)
    expect(playing()).toBe(0)
    expect(rooms()).toEqual([])
    expect(level()).toBeCloseTo(1)
  })
})

describe('a way around the head', () => {
  const ears = () => [...new Set(pathsBetween(from, to).flat())].filter((node) => node instanceof FakeEars)
  const place = (node = ears()[0]) => [node.positionX.value, node.positionY.value, node.positionZ.value]
  const span = { start: 0, end: 4, fadeIn: 0, fadeOut: 0 }

  it('makes no ears for a sound that stays where it is, panned or not', () => {
    open().setFades(span)
    open({ pan: 0.5, spatial_depth: 0.2, spatial_speed: 2 }).setFades(span)
    expect(audio.ctx.nodes.some((node) => node instanceof FakeEars)).toBe(false)
  })

  it('goes from one side to the other behind the head, all in the clock of the sound', () => {
    const interval = vi.spyOn(globalThis, 'setInterval')
    const timeout = vi.spyOn(globalThis, 'setTimeout')
    open({ spatial_path: 'pass_behind', pan: 1 }).setFades(span)
    expect(interval).not.toHaveBeenCalled()
    expect(timeout).not.toHaveBeenCalled()
    expect(panOf()).toBeUndefined()
    expect(ears()).toMatchObject([{ panningModel: 'HRTF', channelCount: 1, channelCountMode: 'explicit', distanceModel: 'inverse', rolloffFactor: 0.85 }])
    const [x0] = place()
    // Only the clock moves: no timer runs
    audio.ctx.advance(2)
    const [, , behind] = place()
    audio.ctx.advance(1.99)
    const [x1] = place()
    expect(x0).toBeGreaterThan(1)
    expect(behind).toBeGreaterThan(0)
    expect(x1).toBeCloseTo(-x0, 1)
  })

  it('opens the air as it comes closer to the nape', () => {
    open({ spatial_path: 'stalk_nape', spatial_depth: 1 }).setFades(span)
    const heard = () => ({ z: place()[2], air: filters()[0].frequency.value, level: level() })
    const far = heard()
    audio.ctx.advance(3.99)
    const near = heard()
    expect(near.z).toBeLessThan(far.z)
    expect(near.air).toBeGreaterThan(far.air)
    expect(near.air).toBeLessThanOrEqual(audio.ctx.sampleRate / 2)
  })

  it('waits at the beginning for an end that is not known, and follows it when it moves', () => {
    const chain = open({ spatial_path: 'pass_behind' })
    chain.setFades({ ...span, end: Infinity })
    const start = place()
    audio.ctx.advance(3)
    expect(place()).toEqual(start)
    chain.setFades({ ...span, end: 6 })
    expect(place()[0]).toBeCloseTo(start[0])
    audio.ctx.advance(3)
    expect(place()[0]).toBeCloseTo(-start[0], 1)
  })

  it('goes around for as long as a loop lasts, moved by a source, and changes speed without a jump', () => {
    const chain = new module.AssetChain(from as unknown as AudioNode, to as unknown as AudioNode, sound({ spatial_path: 'orbit' }), { isLoop: true })
    chain.setFades({ ...span, end: Infinity })
    const cycles = () => [...audio.ctx.sources].filter((source) => source instanceof FakeBufferSource && source.loop && source.buffer?.numberOfChannels === 5) as FakeBufferSource[]
    const [cycle] = cycles()
    const rate = cycle.playbackRate.value
    chain.update(sound({ spatial_path: 'orbit', spatial_speed: 2 }))
    audio.advance(0.2)
    expect(cycles()).toEqual([cycle])
    expect(cycle.playbackRate.value).toBeCloseTo(rate * 2)

    chain.update(sound({ spatial_path: 'orbit', spatial_speed: 2, spatial_depth: 0.2 }))
    expect(cycles()).toHaveLength(2)
    // From where the other one was
    expect(cycles()[1].offset).toBeGreaterThan(0)
    audio.advance(0.3)
    expect(cycles()).toHaveLength(1)
    expect(ears()).toHaveLength(1)
    chain.disconnect()
    audio.advance(0.1)
    expect(cycles()).toEqual([])
  })

  it('crossfades from the cable to the way and back while it plays, and starts where the sound is', () => {
    const chain = open()
    chain.setFades(span)
    audio.advance(3)
    chain.update(sound({ spatial_path: 'pass_behind' }))
    audio.advance(0.01)
    expect(place()[0]).toBeLessThan(0)
    expect(pathsBetween(from, to)).toHaveLength(2)
    audio.advance(0.2)
    expect(pathsBetween(from, to)).toHaveLength(1)
    chain.update(sound())
    audio.advance(0.2)
    expect(ears()).toEqual([])
    expect(level()).toBeCloseTo(1)
  })

  it('leaves no node connected', () => {
    const chain = open({ spatial_path: 'corners', filter_type: 'lowpass' })
    chain.setFades(span)
    const made = audio.ctx.nodes.filter((node) => node.outputs.has(to) || pathsBetween(node, to).length > 0).filter((node) => node !== to && node !== from)
    expect(made.length).toBeGreaterThan(3)
    chain.disconnect()
    expect(made.filter((node) => node.outputs.size > 0)).toEqual([])
  })

  it('counts what an ear lifts in the highest peak', () => {
    const lift = module.highestLift(sound({ spatial_path: 'orbit', pan: 1 }))
    expect(lift).toBeGreaterThanOrEqual(module.highestLift(sound()))
    expect(lift).toBe(SPATIAL_LIFT)
  })

  it('still has a side where the browser has no ears', () => {
    vi.stubGlobal('PannerNode', class { constructor() { throw new Error('NotSupportedError') } })
    open({ spatial_path: 'pass_behind' }).setFades(span)
    expect(panOf()).toBeGreaterThan(0.5)
    audio.ctx.advance(3.99)
    expect(panOf()).toBeLessThan(-0.5)
  })
})

it('has who listens in the middle, looking ahead', () => {
  const { listener } = audio.ctx
  expect(Object.fromEntries(Object.entries(listener).map(([name, param]) => [name, param.value]))).toEqual({
    positionX: 0, positionY: 0, positionZ: 0, forwardX: 0, forwardY: 0, forwardZ: -1, upX: 0, upY: 1, upZ: 0
  })
})
