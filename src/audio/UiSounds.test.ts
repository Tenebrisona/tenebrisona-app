import { afterEach, beforeEach, expect, it } from 'vitest'
import { loadAudio, settle, unloadAudio } from './testing/load-audio'
import type { LoadedAudio } from './testing/load-audio'
import { FakeBufferSource } from './testing/fake-audio-context'

let audio: LoadedAudio
let sounds: typeof import('./UiSounds')

beforeEach(async () => {
  audio = await loadAudio()
  sounds = await import('./UiSounds')
})
afterEach(unloadAudio)

const playing = () => audio.playingOn('sfxBus').filter((node) => node instanceof FakeBufferSource)

it.each([['press', -26, -22], ['hover', -40, -34]] as const)('makes a %s that is short, quiet and never the same', (sound, min, max) => {
  const all = Array.from({ length: 50 }, () => sounds.clickSamples(sound, 48_000))
  for (const samples of all) {
    const peak = 20 * Math.log10(samples.reduce((most, sample) => Math.max(most, Math.abs(sample)), 0))
    expect(peak).toBeGreaterThanOrEqual(min)
    expect(peak).toBeLessThanOrEqual(max)
    expect(samples.length / 48_000).toBeLessThan(0.045)
    expect(Math.abs(samples[0]) + Math.abs(samples[samples.length - 1])).toBe(0)
  }
  expect(new Set(all.map((samples) => samples[100])).size).toBe(50)
})

it('plays on the bus of the effects and leaves no node connected', () => {
  let last: FakeBufferSource | undefined
  for (let i = 0; i < 100; i++) {
    sounds.UiSounds.play('press')
    const [source] = playing() as FakeBufferSource[]
    expect(source.buffer).not.toBe(last?.buffer)
    last = source
    audio.advance(0.05)
    expect(source.outputs.size).toBe(0)
  }
  expect(playing()).toEqual([])
})

it('limits how often a hover is heard, and never a press', () => {
  for (let i = 0; i < 40; i++) {
    sounds.UiSounds.play('hover')
    audio.advance(0.025)
  }
  const hovers = audio.ctx.nodes.filter((node) => node instanceof FakeBufferSource).length
  expect(hovers).toBeGreaterThan(5)
  expect(hovers).toBeLessThanOrEqual(12)
  sounds.UiSounds.play('press')
  sounds.UiSounds.play('press')
  expect(playing()).toHaveLength(2)
})

it('wakes the context with a press, but does not save hovers for later', async () => {
  audio.ctx.state = 'suspended'
  sounds.UiSounds.play('hover')
  await settle()
  expect(audio.ctx.state).toBe('suspended')
  sounds.UiSounds.play('press')
  await settle()
  expect(playing()).toHaveLength(1)
})
