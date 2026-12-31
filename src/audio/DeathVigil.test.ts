import { afterEach, beforeEach, expect, it } from 'vitest'
import { loadAudio, unloadAudio } from './testing/load-audio'
import type { LoadedAudio } from './testing/load-audio'

let audio: LoadedAudio
let vigil: typeof import('./DeathVigil').DeathVigil
let stopAll: () => void
beforeEach(async () => {
  audio = await loadAudio()
  vigil = (await import('./DeathVigil')).DeathVigil
  const { AssetPlayer } = await import('./AssetPlayer')
  stopAll = () => AssetPlayer.stopAll()
})
afterEach(unloadAudio)

const apply = (dying: Record<number, number>, { dead = [] as number[], isVacuum = false } = {}) =>
  vigil.apply({ dying: new Map(Object.entries(dying).map(([id, held]) => [Number(id), held])), dead: new Set(dead) }, isVacuum)
const heard = () => audio.playingOn('madnessBus').length
function beatsIn(seconds: number): number {
  const from = audio.ctx.currentTime
  audio.advance(seconds)
  return audio.ctx.nodes.filter((node) => 'startedAt' in node && 'frequency' in node && Number(node.startedAt) >= from && Number(node.startedAt) < from + seconds).length / 2
}

it('puts a heart over a quieter music, slower at each round', () => {
  apply({ 1: 0 })
  const fast = beatsIn(6)
  expect(audio.level('ambientBus')).toBeCloseTo(0.25)
  apply({ 1: 5 })
  audio.advance(4)
  expect(beatsIn(6)).toBeLessThan(fast * 0.6)
})
it('stops with a death, in a silent room, and the music takes its time', () => {
  apply({ 1: 2 })
  audio.advance(2)
  apply({}, { dead: [1] })
  audio.advance(1)
  expect(heard()).toBe(0)
  expect(audio.level('ambientBus')).toBe(0)
  audio.advance(5)
  expect(audio.level('ambientBus')).toBeGreaterThan(0)
  expect(audio.level('ambientBus')).toBeLessThan(0.6)
  audio.advance(6)
  expect(audio.level('ambientBus')).toBeCloseTo(1)
})
it('gives the music back to who was saved', () => {
  apply({ 1: 0 })
  audio.advance(2)
  apply({})
  audio.advance(4)
  expect(heard()).toBe(0)
  expect(audio.level('sfxBus')).toBeCloseTo(1)
})
it('goes on with the other one after a death', () => {
  apply({ 1: 3, 2: 0 })
  audio.advance(1)
  apply({ 2: 0 }, { dead: [1] })
  audio.advance(2)
  expect(heard()).toBe(0)
  audio.advance(3)
  expect(heard()).toBeGreaterThan(0)
  expect(audio.level('ambientBus')).toBeCloseTo(0.25)
})
it('waits for the end of the vacuum', () => {
  apply({ 1: 0 })
  audio.advance(1)
  apply({ 1: 0 }, { isVacuum: true })
  audio.advance(1)
  expect(vigil.isPlaying()).toBe(false)
  apply({ 1: 0 })
  expect(vigil.isPlaying()).toBe(true)
})
it('stops with "Parar tudo", until another one falls', () => {
  apply({ 1: 0 })
  audio.advance(1)
  stopAll()
  audio.advance(1)
  apply({ 1: 1 })
  expect(heard()).toBe(0)
  expect(audio.level('ambientBus')).toBeCloseTo(1)
  apply({ 1: 1, 2: 0 })
  expect(vigil.isPlaying()).toBe(true)
})
it('leaves nothing behind', () => {
  apply({ 1: 0 })
  audio.advance(1)
  apply({}, { dead: [1] })
  vigil.suspend()
  audio.advance(5)
  expect(heard()).toBe(0)
  expect(audio.level('ambientBus')).toBeCloseTo(1)
})
