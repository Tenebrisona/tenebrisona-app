import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import {
  FakeAudioContext, FakeDelay, FakeExternalSource, FakeGain, FakeSinkElement, FakeStreamDestination, levelBetween, pathsBetween
} from './testing/fake-audio-context'
import { loadAudio, settle, unloadAudio } from './testing/load-audio'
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

describe('the table and the monitor', () => {
  const HEADPHONES = { sinkId: 'headphones', volume: 1, hearsLiveVoice: false }
  const element = () => FakeSinkElement.created.at(-1)!
  const streams = () => audio.ctx.nodes.filter((node) => node instanceof FakeStreamDestination)
  /** How loud each input arrives, over what the outputs do to every sound. */
  const inMonitor = (name: BusName | 'liveVoiceInput') => {
    const stream = streams().at(-1)!
    // The compressor is where the limiter starts, right after the volume of the monitor
    const master = pathsBetween(audio.bus.sfxBus, stream)[0].at(-5)!
    return levelBetween(audio.bus[name], master)
  }
  const atTable = (name: BusName | 'liveVoiceInput') => levelBetween(audio.bus[name], audio.bus.masterOutput)

  it('has nothing of the monitor without a device of its own', async () => {
    const { AudioEngine, ctx } = audio
    const before = ctx.nodes.length
    await AudioEngine.setMonitor({ ...HEADPHONES, sinkId: null })
    await AudioEngine.setMonitor({ ...HEADPHONES, sinkId: '' })
    await AudioEngine.setTableSink('headphones')
    await AudioEngine.setMonitor(HEADPHONES)
    expect(ctx.nodes).toHaveLength(before)
    expect(FakeSinkElement.created).toEqual([])
    expect(AudioEngine.hasMonitor).toBe(false)
  })

  it('sends every bus to both, and the live voice only to the table', async () => {
    await audio.AudioEngine.setMonitor(HEADPHONES)
    expect(element()).toMatchObject({ sinkId: 'headphones', paused: false, playedIn: ['headphones'] })
    for (const name of BUSES) expect([atTable(name), inMonitor(name)], name).toEqual([1, 1])
    expect([atTable('liveVoiceInput'), inMonitor('liveVoiceInput')]).toEqual([1, 0])
    await audio.AudioEngine.setMonitor({ ...HEADPHONES, hearsLiveVoice: true })
    audio.advance(1)
    expect(inMonitor('liveVoiceInput')).toBeCloseTo(1)
    expect(FakeSinkElement.created).toHaveLength(1)
    expect(FakeAudioContext.created).toBe(1)
  })

  it('has a volume for each one', async () => {
    const { AudioEngine, bus, ctx, advance } = audio
    await AudioEngine.setMonitor(HEADPHONES)
    const heard = () => levelBetween(bus.sfxBus, streams()[0])
    const full = heard()
    AudioEngine.setMasterVolume(0)
    advance(1)
    expect(heard()).toBeCloseTo(full)
    expect(levelBetween(bus.sfxBus, ctx.destination)).toBeCloseTo(0)
    AudioEngine.setMasterVolume(1)
    await AudioEngine.setMonitor({ ...HEADPHONES, volume: 0.5 })
    advance(1)
    expect(heard()).toBeCloseTo(full / 2)
  })

  it('keeps both after an effect that comes before or after the monitor', async () => {
    const { AudioEngine, ctx, bus } = audio
    AudioEngine.insertEffect('madnessBus', asNode(new FakeGain(ctx, { gain: 0.5 })))
    await AudioEngine.setMonitor(HEADPHONES)
    AudioEngine.insertEffect('madnessBus', asNode(new FakeGain(ctx, { gain: 0.5 })))
    expect([atTable('madnessBus'), inMonitor('madnessBus')]).toEqual([0.25, 0.25])
    expect(pathsBetween(bus.madnessBus, streams()[0])).toHaveLength(1)
    await AudioEngine.setMonitor({ ...HEADPHONES, sinkId: null })
    AudioEngine.insertEffect('madnessBus', asNode(new FakeGain(ctx, { gain: 0.5 })))
    expect(atTable('madnessBus')).toBe(0.125)
  })

  it('takes the real sounds to where they belong, with no delay in the way of the microphone', async () => {
    const [{ VoiceModulator }, { recordedVoice }] = await Promise.all([import('./VoiceModulator'), import('./RecordedVoice')])
    const { AudioEngine, ctx } = audio
    vi.stubGlobal('navigator', { mediaDevices: { getUserMedia: async () => ({ getTracks: () => [] }) } })
    await AudioEngine.setMonitor(HEADPHONES)
    await VoiceModulator.start()
    audio.advance(1)
    const microphone = ctx.nodes.find((node) => node instanceof FakeExternalSource)!
    const paths = pathsBetween(microphone, ctx.destination)
    expect(paths.length).toBeGreaterThan(0)
    for (const path of paths) {
      const afterChain = path.slice(path.indexOf(audio.bus.liveVoiceInput))
      expect(afterChain[0]).toBe(audio.bus.liveVoiceInput)
      expect(afterChain[1]).toBe(audio.bus.masterOutput)
      expect(afterChain.some((node) => node instanceof FakeDelay)).toBe(false)
    }
    expect(levelBetween(microphone, streams()[0])).toBe(0)
    expect(levelBetween(recordedVoice as unknown as FakeGain, streams()[0])).toBeGreaterThan(0)
    VoiceModulator.stop()
    audio.advance(1)
  })

  it('leaves nothing behind when it ends', async () => {
    const { AudioEngine, bus } = audio
    await AudioEngine.setMonitor(HEADPHONES)
    const [stream] = streams() as FakeStreamDestination[]
    // The monitor may also end because the table takes its device
    await AudioEngine.setTableSink('headphones')
    expect(element()).toMatchObject({ srcObject: null, paused: true })
    expect(stream.track.isLive).toBe(false)
    for (const name of [...BUSES, 'liveVoiceInput'] as const) {
      expect(pathsBetween(bus[name], stream)).toEqual([])
      expect(bus[name].outputs.size).toBe(1)
    }
  })

  it('keeps the last device asked for, whatever the order of the answers', async () => {
    const { AudioEngine, ctx } = audio
    const releaseTable = ctx.sinks.hold()
    const releaseMonitor = FakeSinkElement.sinks.hold()
    const changes = [
      ...['a', 'b', 'c'].map((sinkId) => AudioEngine.setTableSink(sinkId)),
      ...['x', 'y'].map((sinkId) => AudioEngine.setMonitor({ ...HEADPHONES, sinkId }))
    ]
    await settle()
    releaseMonitor()
    releaseTable()
    await Promise.all(changes)
    expect(ctx.sinkId).toBe('c')
    expect(ctx.sinks.asked).not.toContain('b')
    expect(FakeSinkElement.created.map(({ playedIn }) => playedIn)).toEqual([[], ['y']])
    expect(FakeSinkElement.created[0].srcObject).toBeNull()
  })

  it('rejects a device that fails, and goes on with the sound', async () => {
    const { AudioEngine, ctx, bus } = audio
    ctx.sinks.broken.add('gone')
    FakeSinkElement.sinks.broken.add('gone')
    await expect(AudioEngine.setMonitor({ ...HEADPHONES, sinkId: 'gone' })).rejects.toThrow('No such device')
    expect(AudioEngine.hasMonitor).toBe(false)
    await expect(AudioEngine.setTableSink('gone')).rejects.toThrow('No such device')
    expect(pathsBetween(bus.sfxBus, ctx.destination)).toHaveLength(1)
    await AudioEngine.setTableSink('speakers')
    expect(ctx.sinkId).toBe('speakers')
  })

  it('tries to play again with the next sound when it was refused', async () => {
    const { AudioEngine } = audio
    vi.spyOn(console, 'warn').mockImplementation(() => {})
    const play = vi.spyOn(FakeSinkElement.prototype, 'play').mockRejectedValueOnce(new DOMException('Gesture', 'NotAllowedError'))
    await AudioEngine.setMonitor(HEADPHONES)
    expect(element().paused).toBe(true)
    await AudioEngine.resume()
    expect(element().paused).toBe(false)
    expect(play).toHaveBeenCalledTimes(2)
    vi.restoreAllMocks()
  })
})

describe('the broadcast', () => {
  const OPTIONS = { volume: 1, includesLiveVoice: false, mutesTable: false }
  const heardBy = (output: AudioNode | null, name: BusName | 'liveVoiceInput') => levelBetween(audio.bus[name], output as never)

  it('takes every bus, and the live voice only when asked', () => {
    const { AudioEngine, advance } = audio
    const output = AudioEngine.setBroadcast(OPTIONS)
    for (const name of BUSES) expect(heardBy(output, name), name).toBeGreaterThan(0)
    expect(heardBy(output, 'liveVoiceInput')).toBe(0)
    expect(AudioEngine.setBroadcast({ ...OPTIONS, includesLiveVoice: true })).toBe(output)
    advance(1)
    expect(heardBy(output, 'liveVoiceInput')).toBeCloseTo(heardBy(output, 'sfxBus'))
  })

  it('has its own volume, that the general one does not touch', () => {
    const { AudioEngine, ctx, bus, advance } = audio
    const output = AudioEngine.setBroadcast(OPTIONS)
    const full = heardBy(output, 'sfxBus')
    const table = levelBetween(bus.sfxBus, ctx.destination)
    AudioEngine.setBroadcast({ ...OPTIONS, volume: 0.5 })
    advance(1)
    expect(heardBy(output, 'sfxBus')).toBeCloseTo(full / 2)
    expect(levelBetween(bus.sfxBus, ctx.destination)).toBeCloseTo(table)
    AudioEngine.setMasterVolume(0)
    advance(1)
    expect(heardBy(output, 'sfxBus')).toBeCloseTo(full / 2)
  })

  it('silences only the table, and gives its sound back when it ends', async () => {
    const { AudioEngine, ctx, bus, advance } = audio
    await AudioEngine.setMonitor({ sinkId: 'headphones', volume: 1, hearsLiveVoice: false })
    const monitor = ctx.nodes.find((node) => node instanceof FakeStreamDestination)!
    const levels = () => [ctx.destination, monitor].map((end) => levelBetween(bus.ambientBus, end))
    const before = levels()
    const output = AudioEngine.setBroadcast({ ...OPTIONS, mutesTable: true })
    advance(1)
    expect(levels()[0]).toBeCloseTo(0)
    expect(levels()[1]).toBeCloseTo(before[1])
    expect(heardBy(output, 'ambientBus')).toBeGreaterThan(0)
    AudioEngine.setBroadcast(null)
    advance(1)
    levels().forEach((level, i) => expect(level).toBeCloseTo(before[i]))
  })

  it('leaves nothing connected when it ends, even with an effect that came in the middle', () => {
    const { AudioEngine, ctx, bus } = audio
    const output = AudioEngine.setBroadcast(OPTIONS)
    const effect = new FakeGain(ctx, { gain: 0.5 })
    const full = heardBy(output, 'madnessBus')
    AudioEngine.insertEffect('madnessBus', asNode(effect))
    expect(heardBy(output, 'madnessBus')).toBeCloseTo(full / 2)
    expect(AudioEngine.setBroadcast(null)).toBeNull()
    for (const name of [...BUSES, 'liveVoiceInput'] as const) expect(pathsBetween(bus[name], output as never), name).toEqual([])
    expect([...effect.outputs]).toEqual([bus.masterOutput])
    expect(AudioEngine.setBroadcast(OPTIONS)).not.toBe(output)
  })
})
