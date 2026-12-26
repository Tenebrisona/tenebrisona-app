import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { loadAudio, settle, unloadAudio } from './testing/load-audio'
import type { LoadedAudio } from './testing/load-audio'
import { FakeBufferSource, FakeEars, FakeGain, FakeFilter, FakeOscillator, pathsBetween } from './testing/fake-audio-context'
import type { FakeNode, FakeParam, FakeSource } from './testing/fake-audio-context'
import { FakeLibrary } from './testing/fake-media'
import { defaultNativeSound } from '../shared/native-sounds'
import type { NativeSoundConfig, NativeSoundId } from '../shared/native-sounds'
import { NEW_ASSET } from '../shared/testing/new-asset'
import { CHASE_STYLES } from '../shared/types/chase.types'
import type { ChaseDistance, ChaseRole } from '../shared/types/chase.types'
import { NO_CHASE, chaseReducer } from '../state/chase-rules'
import type { ChaseEvent, ChaseState } from '../state/chase-rules'

let audio: LoadedAudio
let chase: typeof import('./ChaseAudio').ChaseAudio
let layers: FakeNode
let native: typeof import('./NativeSounds').NativeSounds
let state: ChaseState
let table: { isPushing: boolean; isVacuum: boolean }

beforeEach(async () => {
  audio = await loadAudio()
  const module = await import('./ChaseAudio')
  chase = module.ChaseAudio
  layers = module.chaseLayers as unknown as FakeNode
  native = (await import('./NativeSounds')).NativeSounds
  state = NO_CHASE
  table = { isPushing: false, isVacuum: false }
  chase.apply(state, table)
})
afterEach(() => {
  unloadAudio()
  vi.restoreAllMocks()
})

function send(event: ChaseEvent): void {
  state = chaseReducer(state, event)
  chase.apply(state, table)
}
function set(change: Partial<typeof table>): void {
  table = { ...table, ...change }
  chase.apply(state, table)
}
const start = (distance: ChaseDistance = 3, role: ChaseRole = 'flee') => send({ type: 'chase_started', distance, role, style: 'foot' })
const goTo = (distance: ChaseDistance) => send({ type: 'distance_changed', distance })
const configure = (id: NativeSoundId, change: Partial<NativeSoundConfig>) => native.configure([{ ...defaultNativeSound(id), ...change }], [])

const into = (target: FakeNode | FakeParam) => audio.ctx.nodes.filter((node) => node.outputs.has(target))
/** The nodes of the loops that started last. */
function loops() {
  const output = into(layers).at(-1) as FakeGain
  const [pulseGain, pursuerGain] = into(output) as FakeGain[]
  const [pulse] = into(pulseGain) as FakeFilter[]
  // The last one, while one panner takes the place of another
  const place = into(pursuerGain).at(-1) as FakeGain
  const [panner] = into(place) as (FakeEars | (FakeNode & { pan: FakeParam }))[]
  const [pursuer] = into(panner) as FakeFilter[]
  const [width] = into(panner instanceof FakeEars ? panner.positionX : panner.pan) as FakeGain[]
  const [turn] = into(width) as FakeOscillator[]
  return { output, pulse, pulseGain, pursuer, pursuerGain, place, panner, width, turn }
}
/** Without the one that only makes the browser read its measures. */
const ears = () => audio.ctx.nodes.filter((node): node is FakeEars => node instanceof FakeEars && pathsBetween(node, layers).length > 0)
/** Meters: the most to each side, above and behind. */
const whereabouts = () => {
  const [{ positionX, positionY, positionZ }] = ears()
  const [width] = into(positionX) as FakeGain[]
  return [positionX.value + width.gain.value, positionY.value, positionZ.value]
}
const isLooping = () => into(layers).length > 0
const looping = () => [...audio.ctx.sources].filter((source) => pathsBetween(source, layers).length > 0)
/** What goes to the madnessBus beside the loops. */
const blows = () => audio.playingOn('madnessBus').filter((source) => pathsBetween(source, layers).length === 0)
const shelf = () => audio.ctx.nodes.find((node): node is FakeFilter => node instanceof FakeFilter && node.type === 'lowshelf')!.gain.value

/** When the notes of the ostinato start in the next seconds. */
function notesIn(seconds: number): number[] {
  const { pulse } = loops()
  const from = audio.ctx.currentTime
  const times = new Set<number>()
  while (audio.ctx.currentTime < from + seconds) {
    for (const source of audio.ctx.sources) {
      const at = source.startedAt!
      if (source instanceof FakeOscillator && source.type === 'sawtooth' && at >= from && at < from + seconds && pathsBetween(source, pulse).length > 0) times.add(at)
    }
    audio.advance(0.1)
  }
  return [...times].sort((a, b) => a - b)
}
const bpmOf = (notes: number[], notesPerBeat: number) => (60 * (notes.length - 1)) / (notes.at(-1)! - notes[0]) / notesPerBeat

function expectClean(): void {
  for (const bus of ['ambientBus', 'sfxBus', 'voiceBus', 'madnessBus'] as const) {
    expect(audio.level(bus), bus).toBeCloseTo(1)
    expect(audio.playingOn(bus), bus).toEqual([])
  }
  expect(isLooping()).toBe(false)
  expect(shelf()).toBeCloseTo(0)
  expect(chase.isEnding()).toBe(false)
}

describe('the distance', () => {
  it.each<[ChaseDistance, number, number]>([[5, 108, 1], [4, 116, 1], [3, 133.6, 2], [2, 146.4, 2], [1, 172, 4]])(
    'at %i has %i beats in a minute', (distance, bpm, notesPerBeat) => {
      start(distance)
      audio.advance(0.2)
      expect(bpmOf(notesIn(6), notesPerBeat)).toBeCloseTo(bpm, 0)
    }
  )

  it('opens the filters, raises the volume and tightens the orbit with each step, and goes back', () => {
    start(5)
    const read = () => {
      const { pulse, pulseGain, pursuer, pursuerGain, turn } = loops()
      const [side, , behind] = whereabouts()
      // The orbit as it is heard: how far to the side for each meter behind
      return [pulse.frequency.value, pulseGain.gain.value, pursuer.frequency.value, pursuerGain.gain.value, side / behind, turn.frequency.value]
    }
    const far = read()
    expect(far[2]).toBeLessThan(420)
    expect(far[4]).toBe(0)
    let before = far
    const { turn } = loops()
    for (const distance of [4, 3, 2, 1] as const) {
      goTo(distance)
      audio.advance(1.2)
      const now = read()
      now.forEach((value, i) => expect(value, `${distance}: ${i}`).toBeGreaterThanOrEqual(before[i]))
      expect(now[2]).toBeGreaterThan(before[2])
      expect(now[4] > 0).toBe(distance <= 3)
      before = now
    }
    expect(before[2]).toBeCloseTo(4800)
    expect(before[3]).toBe(1)
    expect(1 / before[5]).toBeCloseTo(3.2)
    // The same oscillator all along: the orbit never jumps
    expect(loops().turn).toBe(turn)
    goTo(5)
    audio.advance(1.2)
    read().forEach((value, i) => expect(value).toBeCloseTo(far[i]))
  })

  it('has more notes in the same time within reach', () => {
    start(5)
    const far = notesIn(4).length
    goTo(1)
    audio.advance(3)
    expect(notesIn(4).length).toBeGreaterThan(far * 5)
  })

  it('takes some time between two steps', () => {
    start(5)
    goTo(1)
    audio.advance(0.5)
    expect(loops().pursuerGain.gain.value).toBeGreaterThan(0.3)
    expect(loops().pursuerGain.gain.value).toBeLessThan(0.9)
  })

  it('carves the lows of the music only within reach', () => {
    start(2)
    audio.advance(1.2)
    expect(shelf()).toBe(0)
    goTo(1)
    audio.advance(1.2)
    expect(shelf()).toBeCloseTo(-4.5)
    goTo(2)
    audio.advance(1.2)
    expect(shelf()).toBeCloseTo(0)
  })

  it('follows the time of a turn that the Keeper chose, at once', () => {
    start(1)
    configure('chase.pursuer_loop', { dsp_params: { orbit_seconds: 8 } })
    audio.advance(1.2)
    expect(1 / loops().turn.frequency.value).toBeCloseTo(8)
  })
})

it('puts who hunts them close and wide, and what they hunt behind a narrow pulse', () => {
  start(1, 'flee')
  const flee = loops()
  const [cutoff, q] = [flee.pulse.frequency.value, flee.pulse.Q.value]
  const [presence, width] = [flee.pursuerGain.gain.value, flee.width.gain.value]
  send({ type: 'role_set', role: 'pursue' })
  audio.advance(1.2)
  // The same loops, with another focus
  expect(loops().output).toBe(flee.output)
  expect(flee.pulse.frequency.value).toBeGreaterThan(cutoff)
  expect(flee.pulse.Q.value).toBeGreaterThan(q)
  expect(flee.pursuerGain.gain.value).toBeLessThan(presence * 0.7)
  expect(loops().width.gain.value).toBeLessThan(width)
})

describe('the place of the pursuer', () => {
  const BEHIND: [ChaseDistance, number][] = [[5, 4.5], [4, 3.4], [3, 2.3], [2, 1.2], [1, 0.42]]

  it.each(BEHIND)('at %i is %f meters behind the head', (distance, meters) => {
    start(distance)
    expect(ears()).toHaveLength(1)
    const [side, above, behind] = whereabouts()
    expect(behind).toBeCloseTo(meters)
    expect(above).toBe(0)
    expect(side).toBeLessThan(behind)
    expect(ears()[0]).toMatchObject({ panningModel: 'HRTF', rolloffFactor: 0, channelCount: 1 })
    expect(loops().place.gain.value).toBe(1.25)
  })

  it('glides from one distance to the next with the same panner', () => {
    start(5)
    const [panner] = ears()
    goTo(1)
    audio.advance(0.5)
    expect(whereabouts()[2]).toBeCloseTo((4.5 + 0.42) / 2)
    audio.advance(0.6)
    expect(whereabouts()[2]).toBeCloseTo(0.42)
    expect(ears()).toEqual([panner])
  })

  it('is above them in the cosmic style, at any distance', () => {
    send({ type: 'chase_started', distance: 5, role: 'flee', style: 'cosmic' })
    expect(whereabouts()[1]).toBe(1.6)
    goTo(1)
    audio.advance(1.2)
    expect(whereabouts()[1]).toBe(1.6)
  })

  it('is only a side for who hunts, without any panner of three dimensions', () => {
    start(1, 'pursue')
    goTo(3)
    audio.advance(1.2)
    expect(audio.ctx.nodes.filter((node) => node instanceof FakeEars && node.outputs.size > 0)).toEqual([])
    expect(loops().width.gain.value).toBeCloseTo(0.4 * 0.35)
    expect(loops().place.gain.value).toBe(1)
  })

  it('is only a side where the browser has no ears', () => {
    vi.stubGlobal('PannerNode', class { constructor() { throw new Error('NotSupportedError') } })
    start(1)
    goTo(3)
    audio.advance(1.2)
    expect(ears()).toEqual([])
    expect(loops().width.gain.value).toBeCloseTo(0.4)
    expect(loops().place.gain.value).toBe(1)
  })

  it('crosses from one panner to the other when the role changes, and back', () => {
    start(2)
    audio.advance(1)
    const flee = loops()
    send({ type: 'role_set', role: 'pursue' })
    const hunt = loops()
    expect(hunt.panner).not.toBe(flee.panner)
    expect(hunt.turn).toBe(flee.turn)
    expect(hunt.place.gain.value).toBe(0)
    audio.advance(0.025)
    expect(flee.place.gain.value).toBeCloseTo(0.625)
    expect(hunt.place.gain.value).toBeCloseTo(0.5)
    audio.advance(0.6)
    expect(ears()).toEqual([])
    for (const node of [flee.panner, flee.place, flee.width]) {
      expect(node.outputs.size).toBe(0)
      expect(into(node)).toEqual([])
    }
    send({ type: 'role_set', role: 'flee' })
    audio.advance(0.6)
    expect(ears()).toHaveLength(1)
    expect(whereabouts()[2]).toBeCloseTo(1.2)
    expect(into(loops().pursuerGain)).toHaveLength(1)
  })

  it.each([0, 0.02, 1])('leaves nothing connected when the chase ends %f s after the role changes', (seconds) => {
    start(1)
    audio.advance(1)
    const before = loops()
    send({ type: 'role_set', role: 'pursue' })
    const after = loops()
    audio.advance(seconds)
    // The shortest fade: the loops are gone before the old panner would be
    send({ type: 'chase_ended', outcome: 'caught' })
    audio.advance(10)
    for (const { turn, width, panner, place, pursuer, pursuerGain, output } of [before, after]) {
      for (const node of [turn, width, panner, place, pursuer, pursuerGain, output]) expect(node.outputs.size).toBe(0)
    }
    expectClean()
  })
})

describe('an obstacle', () => {
  it('that stops them cuts the music and the loops for a moment, under the crash', () => {
    start()
    audio.advance(1)
    send({ type: 'obstacle_failed' })
    audio.advance(0.05)
    expect(audio.level('ambientBus')).toBe(0)
    expect(audio.level('sfxBus')).toBe(1)
    expect(loops().output.gain.value).toBe(0)
    expect(blows().length).toBeGreaterThan(0)
    audio.advance(0.175)
    expect(audio.level('ambientBus')).toBe(0)
    audio.advance(0.35)
    expect(audio.level('ambientBus')).toBe(1)
    expect(loops().output.gain.value).toBe(1)
    audio.advance(4)
    expect(blows()).toEqual([])
  })

  it('counts again when the second stumble comes before the end of the first', () => {
    start()
    audio.advance(1)
    send({ type: 'obstacle_failed' })
    audio.advance(0.2)
    send({ type: 'obstacle_failed' })
    // The first one would be on its way back
    audio.advance(0.2)
    expect(audio.level('ambientBus')).toBe(0)
    audio.advance(0.4)
    expect(audio.level('ambientBus')).toBe(1)
    expect(loops().output.gain.value).toBe(1)
    audio.advance(4)
    expect(blows()).toEqual([])
  })

  it('that they overcome is heard over the music, which goes on', () => {
    start()
    audio.advance(1)
    send({ type: 'obstacle_cleared' })
    for (let i = 0; i < 20; i++) {
      audio.advance(0.025)
      expect(audio.level('ambientBus')).toBe(1)
      expect(loops().output.gain.value).toBe(1)
    }
    expect(blows().length).toBeGreaterThan(0)
  })

  it('is not heard again when something else changes', () => {
    start()
    send({ type: 'obstacle_cleared' })
    audio.advance(4)
    goTo(2)
    set({ isPushing: true })
    audio.advance(0.1)
    expect(blows()).toEqual([])
  })
})

it('gives the room to a pushed roll, and takes it back', () => {
  start()
  set({ isPushing: true })
  audio.advance(0.35)
  expect(loops().output.gain.value).toBeCloseTo(0.25)
  // A stumble in the middle returns to the level of the roll
  send({ type: 'obstacle_failed' })
  audio.advance(0.6)
  expect(loops().output.gain.value).toBeCloseTo(0.25)
  set({ isPushing: false })
  audio.advance(0.4)
  expect(loops().output.gain.value).toBeLessThan(1)
  audio.advance(0.5)
  expect(loops().output.gain.value).toBe(1)
})

describe('the end', () => {
  it('is a long breath when they escape, with the music untouched', () => {
    start(1)
    audio.advance(2)
    send({ type: 'chase_ended', outcome: 'escaped' })
    expect(chase.isEnding()).toBe(true)
    audio.advance(0.6)
    expect(looping().length).toBeGreaterThan(0)
    expect(blows().length).toBeGreaterThan(0)
    expect(audio.level('ambientBus')).toBe(1)
    expect(shelf()).toBeLessThan(-3)
    audio.advance(0.7)
    expect(looping()).toEqual([])
    audio.advance(1.8)
    expect(shelf()).toBeCloseTo(0)
    audio.advance(6)
    expectClean()
  })

  it('is a dry cut when they are caught, and the music waits before it comes back', () => {
    start(1)
    audio.advance(2)
    send({ type: 'chase_ended', outcome: 'caught' })
    audio.advance(0.075)
    expect(audio.level('ambientBus')).toBe(0)
    expect(audio.level('sfxBus')).toBe(0)
    expect(audio.level('madnessBus')).toBe(1)
    expect(blows().length).toBeGreaterThan(0)
    audio.advance(2.3)
    expect(audio.level('ambientBus')).toBe(0)
    audio.advance(1.6)
    expect(audio.level('ambientBus')).toBeGreaterThan(0.3)
    expect(audio.level('ambientBus')).toBeLessThan(0.7)
    audio.advance(4)
    expectClean()
  })

  it.each<ChaseEvent>([{ type: 'chase_ended', outcome: 'aborted' }, { type: 'screen_left' }, { type: 'reset' }])('has no blow with $type', (event) => {
    start(1)
    audio.advance(1)
    send({ type: 'obstacle_cleared' })
    audio.advance(0.1)
    send(event)
    expect(chase.isEnding()).toBe(false)
    audio.advance(0.45)
    expect(blows()).toEqual([])
    audio.advance(1)
    expectClean()
  })

  it('gives the music back at once when another chase starts', () => {
    start()
    send({ type: 'chase_ended', outcome: 'caught' })
    audio.advance(0.5)
    start()
    audio.advance(0.6)
    expect(audio.level('ambientBus')).toBe(1)
    expect(blows()).toEqual([])
    expect(chase.isEnding()).toBe(false)
  })

  it.each(['escaped', 'caught'] as const)('tells when %s is over', (outcome) => {
    const changes: boolean[] = []
    start()
    chase.subscribe(() => changes.push(chase.isEnding()))
    send({ type: 'chase_ended', outcome })
    expect(changes.at(-1)).toBe(true)
    audio.advance(10)
    expect(changes.at(-1)).toBe(false)
  })

  it('does not wait for a sound that is turned off, before or in the middle', () => {
    configure('chase.escape_relief', { enabled: false })
    start()
    send({ type: 'chase_ended', outcome: 'escaped' })
    expect(chase.isEnding()).toBe(false)
    configure('chase.escape_relief', { enabled: true })
    audio.advance(2)
    expect(blows()).toEqual([])
    start()
    send({ type: 'chase_ended', outcome: 'escaped' })
    audio.advance(0.5)
    configure('chase.escape_relief', { enabled: false })
    expect(chase.isEnding()).toBe(false)
    audio.advance(2)
    expectClean()
  })
})

describe('the vacuum', () => {
  it('stops the loops, holds the blows, and gives back the distance of now', () => {
    start(5)
    audio.advance(1)
    set({ isVacuum: true })
    audio.advance(1)
    expect(isLooping()).toBe(false)
    expect(audio.playingOn('madnessBus')).toEqual([])
    goTo(1)
    send({ type: 'obstacle_failed' })
    audio.advance(0.1)
    expect(audio.playingOn('madnessBus')).toEqual([])
    expect(audio.level('ambientBus')).toBe(1)
    set({ isVacuum: false })
    audio.advance(0.1)
    expect(blows()).toEqual([])
    expect(looping().length).toBeGreaterThan(0)
    expect(loops().pursuer.frequency.value).toBe(4800)
  })

  it.each(['escaped', 'caught'] as const)('does not silence %s, which also ends it', (outcome) => {
    start()
    set({ isVacuum: true })
    audio.advance(1)
    send({ type: 'chase_ended', outcome })
    set({ isVacuum: false })
    audio.advance(0.1)
    expect(blows().length).toBeGreaterThan(0)
    audio.advance(10)
    expectClean()
  })
})

it('crosses to the sounds of another place, and leaves none of the old one', () => {
  start()
  audio.advance(2)
  const old = loops().output
  let isFirst = true
  for (const style of [...CHASE_STYLES].reverse()) {
    send({ type: 'style_set', style })
    if (isFirst) {
      audio.advance(0.25)
      expect(into(layers)).toHaveLength(2)
      expect(loops().output.gain.value).toBeCloseTo(0.5, 1)
      isFirst = false
    }
  }
  audio.advance(1.2)
  expect(into(layers)).toEqual([loops().output])
  expect(loops().output).not.toBe(old)
  expect(loops().output.gain.value).toBe(1)
  expect(pathsBetween(old, layers)).toEqual([])
  const endless = [...audio.ctx.sources].filter((source) => source.endsAt === Infinity && pathsBetween(source, old).length > 0)
  expect(endless).toEqual([])
})

it('plays a file of the Keeper faster as they get closer', async () => {
  const library = new FakeLibrary(audio.ctx)
  library.files.set(1, { duration: 20 })
  const file = { ...NEW_ASSET, id: 1, type: 'ambience' as const, title: 'Hounds', file_path: '1.wav' }
  native.configure([{ ...defaultNativeSound('chase.pursuer_loop'), mode: 'custom', custom_asset_id: 1 }], [file])
  await settle()
  start(5)
  const files = () => looping().filter((source: FakeSource): source is FakeBufferSource => source instanceof FakeBufferSource && source.buffer!.duration > 3.5)
  audio.advance(0.1)
  expect(files()).toHaveLength(1)
  expect(files()[0].playbackRate.value).toBeCloseTo(0.94)
  goTo(1)
  audio.advance(1.2)
  expect(files()[0].playbackRate.value).toBeCloseTo(1.1)
  expect(1 / loops().turn.frequency.value).toBeCloseTo(3.2)
  send({ type: 'chase_ended', outcome: 'aborted' })
  audio.advance(1)
  expectClean()
})

describe('silence', () => {
  it.each(['obstacle_failed', 'escaped', 'caught'] as const)('comes with "Parar tudo" after %s', async (happening) => {
    const { AssetPlayer } = await import('./AssetPlayer')
    start(1)
    audio.advance(1)
    send(happening === 'obstacle_failed' ? { type: happening } : { type: 'chase_ended', outcome: happening })
    audio.advance(0.1)
    AssetPlayer.stopAll()
    expect(chase.isEnding()).toBe(false)
    send({ type: 'chase_ended', outcome: 'aborted' })
    audio.advance(3.5)
    expectClean()
  })

  it.each<ChaseEvent>([{ type: 'obstacle_failed' }, { type: 'chase_ended', outcome: 'caught' }, { type: 'style_set', style: 'cosmic' }])(
    'comes with the end of the session after $type, and nothing returns', (event) => {
      const timers = vi.getTimerCount()
      const sources = audio.ctx.sources.size
      start(1)
      audio.advance(1)
      send(event)
      audio.advance(0.1)
      chase.suspend()
      audio.advance(1.2)
      expectClean()
      expect(vi.getTimerCount()).toBe(timers)
      // The orbit has no way to a bus, so it is counted here
      expect(audio.ctx.sources.size).toBe(sources)
      audio.advance(10)
      expectClean()
    }
  )

  it('opens on what had already happened without a blow', () => {
    chase.suspend()
    state = { ...NO_CHASE, isActive: true, distance: 2, round: 4, lastEvent: 'obstacle_failed', happenings: 3 }
    chase.apply(state, table)
    audio.advance(0.2)
    expect(blows()).toEqual([])
    expect(looping().length).toBeGreaterThan(0)
    chase.suspend()
    state = { ...NO_CHASE, lastEvent: 'caught', happenings: 4 }
    chase.apply(state, table)
    audio.advance(2)
    expectClean()
  })
})
