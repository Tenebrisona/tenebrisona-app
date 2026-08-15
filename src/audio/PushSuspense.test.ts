import { afterEach, beforeEach, expect, it } from 'vitest'
import { loadAudio, unloadAudio } from './testing/load-audio'
import type { LoadedAudio } from './testing/load-audio'
import { levelBetween, pathsBetween } from './testing/fake-audio-context'
import { defaultNativeSound } from '../shared/native-sounds'
import type { NativeSoundId } from '../shared/native-sounds'

let audio: LoadedAudio
let push: typeof import('./PushSuspense').PushSuspense
let native: typeof import('./NativeSounds').NativeSounds

beforeEach(async () => {
  audio = await loadAudio()
  push = (await import('./PushSuspense')).PushSuspense
  native = (await import('./NativeSounds')).NativeSounds
})
afterEach(unloadAudio)

const hold = () => push.apply({ isPushing: true, lastPush: null })
const end = (lastPush: 'success' | 'fail' | null) => push.apply({ isPushing: false, lastPush })
const turn = (id: NativeSoundId, enabled: boolean) => native.configure([{ ...defaultNativeSound(id), enabled }], [])
const heard = () => audio.playingOn('madnessBus').length
/** Beats that begin in the next seconds. Each one has two strokes. */
function beatsIn(seconds: number): number {
  const from = audio.ctx.currentTime
  audio.advance(seconds)
  const strokes = audio.ctx.nodes.filter(
    (node) => 'startedAt' in node && 'frequency' in node && Number(node.startedAt) >= from && Number(node.startedAt) < from + seconds
  )
  return strokes.length / 2
}

it('lowers the music under a heart that speeds up', () => {
  hold()
  const slow = beatsIn(5)
  expect(audio.level('ambientBus')).toBeCloseTo(0.2)
  expect(audio.level('sfxBus')).toBeCloseTo(0.2)
  expect(audio.level('madnessBus')).toBe(1)
  audio.advance(20)
  expect(beatsIn(5)).toBeGreaterThan(slow * 2)
})

it('has the heart, the panting and the quiet of the music in the first second', () => {
  hold()
  audio.advance(1)
  expect(audio.level('ambientBus')).toBeCloseTo(0.2)
  const started = audio.ctx.nodes.filter((node) => 'startedAt' in node && node.startedAt !== null && Number(node.startedAt) > 0 && Number(node.startedAt) < 0.5)
  const [hearts, noises] = [true, false].map((isTone) => started.filter((node) => 'frequency' in node === isTone).length)
  // Two strokes, with a valve each, and one breath
  expect(hearts).toBe(2)
  expect(noises).toBe(3)
})

it('ignores the same state sent again', () => {
  hold()
  audio.advance(5)
  const before = heard()
  hold()
  expect(heard()).toBe(before)
})

it.each(['success', null] as const)('brings the music back after %s, and ends by itself', (result) => {
  hold()
  audio.advance(3)
  end(result)
  audio.advance(3)
  expect(heard() > 0).toBe(result === 'success')
  audio.advance(5)
  expect(audio.level('ambientBus')).toBe(1)
  expect(heard()).toBe(0)
})

it('goes silent after a failure, then hits, then brings the music back', () => {
  hold()
  audio.advance(3)
  end('fail')
  audio.advance(0.1)
  expect(audio.level('ambientBus')).toBe(0)
  expect(heard()).toBe(0)
  audio.advance(0.7)
  expect(heard()).toBe(0)
  audio.advance(0.2)
  expect(heard()).toBeGreaterThan(0)
  audio.advance(4.5)
  expect(audio.level('ambientBus')).toBe(0)
  audio.advance(7)
  expect(audio.level('ambientBus')).toBe(1)
  expect(heard()).toBe(0)
})

it('cancels the blow when the dice are held again in the silence of the failure', () => {
  hold()
  audio.advance(3)
  end('fail')
  audio.advance(0.5)
  hold()
  audio.advance(15)
  // The blow has a sawtooth scream; the heart has none
  const blow = audio.ctx.nodes.filter((node) => 'type' in node && node.type === 'sawtooth')
  expect(blow).toEqual([])
  // The music stays low instead of coming back at the time of the first roll
  expect(audio.level('ambientBus')).toBeCloseTo(0.2)
  expect(heard()).toBeGreaterThan(0)
})

it.each(['success', null] as const)('fades the last heart without a jump when a roll is pushed right after %s', (result) => {
  hold()
  audio.advance(20)
  // The output of the whole heart, after the envelope of each beat
  const [path] = pathsBetween(audio.playingOn('madnessBus')[0], audio.bus.madnessBus)
  const volume = () => levelBetween(path.at(-3)!, audio.bus.madnessBus)
  end(result)
  audio.advance(0.5)
  const before = volume()
  expect(before).toBeGreaterThan(0.5)
  hold()
  audio.advance(0.025)
  expect(volume()).toBeCloseTo(before, 1)
  audio.advance(2)
  expect(volume()).toBe(0)
  expect(heard()).toBeGreaterThan(0)
})

it('stops everything, also what was still to come, when it is suspended', () => {
  hold()
  audio.advance(1)
  end('fail')
  audio.advance(0.5)
  push.suspend()
  audio.advance(1)
  expect(audio.level('ambientBus')).toBe(1)
  // The blow was due by now
  expect(heard()).toBe(0)
  audio.advance(10)
  expect(audio.level('ambientBus')).toBe(1)
  expect(heard()).toBe(0)
})

it.each(['success', 'fail'] as const)('tells that the end of %s is heard, until it is over', (result) => {
  const changes: boolean[] = []
  push.subscribe(() => changes.push(push.isEnding()))
  hold()
  audio.advance(1)
  expect(push.isEnding()).toBe(false)
  end(result)
  expect(push.isEnding()).toBe(true)
  audio.advance(15)
  expect(push.isEnding()).toBe(false)
  expect(changes.at(-1)).toBe(false)
})

it('has no end to wait for after a success whose sound is turned off', () => {
  turn('push.success_chord', false)
  hold()
  audio.advance(1)
  end('success')
  expect(push.isEnding()).toBe(false)
  // It is not heard late either, once the heart is gone
  turn('push.success_chord', true)
  audio.advance(3)
  expect(heard()).toBe(0)
})

it('waits only for the music after a failure whose blow is turned off', () => {
  turn('push.fail_impact', false)
  hold()
  audio.advance(1)
  end('fail')
  expect(push.isEnding()).toBe(true)
  audio.advance(15)
  expect(push.isEnding()).toBe(false)
  expect(audio.level('ambientBus')).toBe(1)
})

it('ends when its sound is turned off in the middle, and does not come back with it', () => {
  const changes: boolean[] = []
  hold()
  audio.advance(1)
  end('success')
  audio.advance(1)
  push.subscribe(() => changes.push(push.isEnding()))
  turn('push.success_chord', false)
  expect(push.isEnding()).toBe(false)
  expect(changes).toEqual([false])
  audio.advance(3)
  turn('push.success_chord', true)
  audio.advance(1)
  expect(heard()).toBe(0)
})
