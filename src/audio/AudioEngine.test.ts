import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { FakeAudioContext, FakeGain, levelBetween, pathsBetween } from './testing/fake-audio-context'
import { loadAudio, unloadAudio } from './testing/load-audio'
import type { LoadedAudio } from './testing/load-audio'
import type { BusName } from './AudioEngine'

const BUSES: BusName[] = ['ambientBus', 'sfxBus', 'voiceBus', 'madnessBus']
const asNode = (node: FakeGain) => node as unknown as AudioNode

let audio: LoadedAudio
beforeEach(async () => {
  audio = await loadAudio()
})
afterEach(unloadAudio)

it('is the only one that creates an AudioContext', async () => {
  await Promise.all([import('./SessionAudio'), import('./AssetPlayer'), import('./VoiceModulator')])
  expect(FakeAudioContext.created).toBe(1)
})

it('sends every bus to the speakers only through the general volume and the limiter', () => {
  const { ctx, bus, AudioEngine } = audio
  for (const name of BUSES) {
    const paths = pathsBetween(bus[name], ctx.destination)
    expect(paths).toHaveLength(1)
    expect(paths[0]).toContain(bus.masterOutput)
    expect(paths[0].at(-2)).toBe(AudioEngine.output)
  }
})

describe('insertEffect', () => {
  it('puts effects in series, in the order they come, and leaves no direct way around them', () => {
    const { AudioEngine, ctx, bus, level } = audio
    const [first, input, output, last] = [0.5, 1, 0.5, 0.5].map((gain) => new FakeGain(ctx, { gain }))
    input.connect(output)
    AudioEngine.insertEffect('ambientBus', asNode(first))
    AudioEngine.insertEffect('ambientBus', asNode(input), asNode(output))
    AudioEngine.insertEffect('ambientBus', asNode(last))

    expect(pathsBetween(bus.ambientBus, bus.masterOutput)).toEqual([
      [bus.ambientBus, first, input, output, last, bus.masterOutput]
    ])
    expect(level('ambientBus')).toBe(0.125)
  })

  it('changes only the chosen bus', () => {
    const { AudioEngine, ctx, level } = audio
    AudioEngine.insertEffect('sfxBus', asNode(new FakeGain(ctx, { gain: 0 })))
    expect(BUSES.map(level)).toEqual([1, 0, 1, 1])
  })
})

it('follows the last volume chosen, even in the middle of the way to another', () => {
  const { AudioEngine, ctx, bus, advance } = audio
  const output = () => levelBetween(bus.voiceBus, ctx.destination) / levelBetween(bus.masterOutput, ctx.destination)
  AudioEngine.setMasterVolume(0)
  advance(0.025)
  AudioEngine.setMasterVolume(0.8)
  expect((bus.masterOutput as FakeGain).gain.value).toBeLessThan(0.5)
  advance(1)
  expect(output()).toBeCloseTo(1)
  expect((bus.masterOutput as FakeGain).gain.value).toBeCloseTo(0.8)
})

it('reports a file that the library no longer finds', async () => {
  vi.stubGlobal('fetch', async () => new Response(null, { status: 404 }))
  await expect(audio.AudioEngine.decodeAsset(7)).rejects.toThrow('Asset 7 is not available (404)')
})
