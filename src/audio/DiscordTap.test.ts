import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { FakeNode, levelBetween, pathsBetween } from './testing/fake-audio-context'
import type { FakeAudioContext } from './testing/fake-audio-context'
import { loadAudio, settle, unloadAudio } from './testing/load-audio'
import type { LoadedAudio } from './testing/load-audio'

const OPTIONS = { volume: 1, includesLiveVoice: false, mutesTable: false }
const SECOND_US = 1_000_000

class FakeTapNode extends FakeNode {
  static created: FakeTapNode[] = []
  readonly port = { onmessage: null as ((event: { data: Float32Array }) => void) | null, postMessage: vi.fn(), close: vi.fn() }
  constructor(ctx: FakeAudioContext) {
    super(ctx)
    FakeTapNode.created.push(this)
  }
}
class FakeEncoder {
  static created: FakeEncoder[] = []
  static supported = true
  static isConfigSupported = async (config: AudioEncoderConfig) => ({ supported: FakeEncoder.supported, config })
  state = 'unconfigured'
  encodeQueueSize = 0
  config: AudioEncoderConfig | null = null
  readonly encoded: { timestamp: number; numberOfFrames: number }[] = []
  readonly init: AudioEncoderInit
  constructor(init: AudioEncoderInit) {
    this.init = init
    FakeEncoder.created.push(this)
  }
  configure(config: AudioEncoderConfig) {
    this.config = config
    this.state = 'configured'
  }
  encode(block: FakeData) {
    this.encoded.push(block.init)
  }
  close() {
    if (this.state === 'closed') throw new Error('InvalidStateError')
    this.state = 'closed'
  }
}
class FakeData {
  static open = 0
  readonly init: AudioDataInit
  constructor(init: AudioDataInit) {
    this.init = init
    FakeData.open++
  }
  close() {
    FakeData.open--
  }
}

let audio: LoadedAudio
let tap: (typeof import('./DiscordTap'))['DiscordTap']
const addModule = vi.fn(async () => {})
const onPacket = vi.fn<(packet: Uint8Array) => void>()
const onFailure = vi.fn<(error: unknown) => void>()
const node = () => FakeTapNode.created.at(-1)!
const encoder = () => FakeEncoder.created.at(-1)!
const render = (blocks = 1) => {
  for (let i = 0; i < blocks; i++) node().port.onmessage?.({ data: new Float32Array(audio.ctx.sampleRate / 25) })
}
/** The tap also goes to the speakers, with the silence that only the real worklet makes. */
const table = () => levelBetween(audio.AudioEngine.output as never, audio.ctx.destination)

beforeEach(async () => {
  vi.clearAllMocks()
  FakeTapNode.created = []
  FakeEncoder.created = []
  FakeEncoder.supported = true
  FakeData.open = 0
  audio = await loadAudio()
  vi.stubGlobal('AudioWorkletNode', FakeTapNode)
  vi.stubGlobal('AudioEncoder', FakeEncoder)
  vi.stubGlobal('AudioData', FakeData)
  Object.assign(audio.ctx, { audioWorklet: { addModule } })
  tap = (await import('./DiscordTap')).DiscordTap
})
afterEach(unloadAudio)

it('has no node, worklet or encoder until it starts', () => {
  tap.update(OPTIONS)
  tap.stop()
  expect([FakeTapNode.created, FakeEncoder.created, addModule.mock.calls]).toEqual([[], [], []])
})

it('encodes the sum in stereo Opus of 128 kbit/s and 20 ms', async () => {
  await tap.start(OPTIONS, onPacket, onFailure)
  expect(encoder().config).toMatchObject({
    codec: 'opus', sampleRate: audio.ctx.sampleRate, numberOfChannels: 2, bitrate: 128_000, opus: { format: 'opus', frameDuration: 20_000 }
  })
  expect(levelBetween(audio.bus.sfxBus, node())).toBeGreaterThan(0)
  expect(pathsBetween(audio.bus.liveVoiceInput, node()).length).toBeGreaterThan(0)
  expect(levelBetween(audio.bus.liveVoiceInput, node())).toBe(0)
  render(3)
  expect(encoder().encoded.map(({ timestamp }) => timestamp)).toEqual([0, SECOND_US / 50, SECOND_US / 25])
  expect(FakeData.open).toBe(0)
  encoder().init.output({ byteLength: 3, copyTo: (to: Uint8Array) => to.set([7, 8, 9]) } as never, {})
  expect([...onPacket.mock.calls[0][0]]).toEqual([7, 8, 9])
})

it('drops blocks while the encoder is late, instead of keeping them all', async () => {
  await tap.start(OPTIONS, onPacket, onFailure)
  encoder().encodeQueueSize = 26
  render(10)
  expect(encoder().encoded).toHaveLength(0)
  encoder().encodeQueueSize = 0
  render()
  expect(encoder().encoded[0].timestamp).toBe(SECOND_US / 5)
})

it('takes everything away when it stops, and can start again', async () => {
  await tap.start({ ...OPTIONS, mutesTable: true }, onPacket, onFailure)
  audio.advance(1)
  expect(table()).toBeCloseTo(0)
  const [first, its] = [node(), encoder()]
  tap.stop()
  tap.stop()
  audio.advance(1)
  expect(its.state).toBe('closed')
  expect(first.port.postMessage).toHaveBeenCalledTimes(1)
  expect(first.port.close).toHaveBeenCalledTimes(1)
  expect(first.port.onmessage).toBeNull()
  expect(first.outputs.size).toBe(0)
  expect(pathsBetween(audio.bus.sfxBus, first)).toEqual([])
  expect(table()).toBeGreaterThan(0)
  await tap.start(OPTIONS, onPacket, onFailure)
  expect(FakeTapNode.created).toHaveLength(2)
  expect(addModule).toHaveBeenCalledTimes(1)
})

it('changes while it runs without a new encoder', async () => {
  await tap.start(OPTIONS, onPacket, onFailure)
  await tap.start({ ...OPTIONS, includesLiveVoice: true, mutesTable: true }, onPacket, onFailure)
  audio.advance(1)
  expect(levelBetween(audio.bus.liveVoiceInput, node())).toBeGreaterThan(0)
  expect(table()).toBeCloseTo(0)
  expect(FakeEncoder.created).toHaveLength(1)
})

it('does not start after a stop that came while it loaded, nor silences the table before', async () => {
  let arrive = () => {}
  addModule.mockImplementationOnce(() => new Promise((resolve) => {
    arrive = () => resolve()
  }))
  const starting = tap.start({ ...OPTIONS, mutesTable: true }, onPacket, onFailure)
  await settle()
  tap.update({ ...OPTIONS, mutesTable: true })
  audio.advance(1)
  expect(table()).toBeGreaterThan(0)
  tap.stop()
  arrive()
  await starting
  expect(FakeTapNode.created).toEqual([])
  expect(onFailure).not.toHaveBeenCalled()
})

it('gives up once, with nothing left, when the encoder fails or does not exist', async () => {
  await tap.start({ ...OPTIONS, mutesTable: true }, onPacket, onFailure)
  const { init } = encoder()
  encoder().state = 'closed'
  init.error(new DOMException('broken'))
  init.error(new DOMException('again'))
  audio.advance(1)
  expect(onFailure).toHaveBeenCalledTimes(1)
  expect(node().outputs.size).toBe(0)
  expect(table()).toBeGreaterThan(0)
  FakeEncoder.supported = false
  await tap.start(OPTIONS, onPacket, onFailure)
  expect(onFailure).toHaveBeenCalledTimes(2)
  expect(FakeTapNode.created).toHaveLength(1)
})
