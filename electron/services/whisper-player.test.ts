import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { shotTrajectory } from '../../src/shared/spatial.js'
import { createWhisperPlayer } from './whisper-player.js'
import type { PlayerCue } from './whisper-player.js'
import type { PhoneFile } from './whisper-protocol.js'

const NOW = 10
const START = NOW + 0.02
const RATE = 32_000
const trajectory = shotTrajectory('stalk_nape', { depth: 1, speed: 1, side: 1 })

const createParam = () => ({
  value: 0, setValueAtTime: vi.fn(), linearRampToValueAtTime: vi.fn(), cancelScheduledValues: vi.fn()
})
class FakeNode {
  [key: string]: unknown
  readonly kind: string
  readonly next: FakeNode[] = []
  disconnect = vi.fn()
  constructor(kind: string, params: string[] = []) {
    this.kind = kind
    for (const name of params) this[name] = createParam()
  }
  connect(node: FakeNode) {
    this.next.push(node)
    return node
  }
  param(name: string) { return this[name] as ReturnType<typeof createParam> }
}

const PARAMS = {
  Gain: ['gain'], DynamicsCompressor: ['threshold', 'ratio', 'attack', 'release'], WaveShaper: [], BiquadFilter: ['frequency', 'Q'],
  Panner: ['positionX', 'positionY', 'positionZ'], StereoPanner: ['pan'], BufferSource: ['playbackRate']
}

function setUp(change: (context: Record<string, unknown>) => void = () => {}) {
  const nodes: FakeNode[] = []
  const context: Record<string, unknown> = { currentTime: NOW, sampleRate: RATE, decodeAudioData: async () => ({ duration: 4 }) }
  for (const [kind, params] of Object.entries(PARAMS)) {
    context[`create${kind}`] = vi.fn(() => {
      const node = new FakeNode(kind, params)
      if (kind === 'BufferSource') Object.assign(node, { start: vi.fn(), stop: vi.fn() })
      nodes.push(node)
      return node
    })
  }
  change(context)
  const say = vi.fn()
  let entry!: FakeNode
  const createSynth = () => (_code: string, to: unknown) => {
    entry = to as FakeNode
    return { duration: 3, stop: () => {} }
  }
  // As a browser receives it: from its source
  const create = new Function(`return ${createWhisperPlayer}`)() as typeof createWhisperPlayer
  const player = create(
    context as unknown as AudioContext, new FakeNode('destination') as unknown as AudioNode,
    { createSynth: createSynth as never, createAcoustics: (() => ({})) as never }, { say, load: async () => new ArrayBuffer(0), timeoutMs: 1000 }
  )
  const output = nodes[0]
  nodes.length = 0
  return {
    player, say, nodes, output,
    play: async (cue: Omit<PlayerCue, 'id'>) => {
      player.play({ id: 'x', ...cue })
      await vi.advanceTimersByTimeAsync(0)
      expect(say).toHaveBeenCalledWith({ type: 'ack', id: 'x' })
      return cue.file ? nodes.find(({ kind }) => kind === 'BufferSource')! : entry
    }
  }
}

const file = (extra: Partial<PhoneFile> = {}): PhoneFile => ({
  ticket: 't', startMs: 1000, endMs: null, volume: 1, playbackRate: 2, filterType: 'off', filterHz: 1000, filterQs: [], pan: 0,
  fadeInMs: 0, fadeOutMs: 0, room: 0, vintage: 0, trajectory: null, ...extra
})
/** Each node from this one to the output. */
function wayOf(node: FakeNode, output: FakeNode): FakeNode[] {
  const way = [node]
  while (way.at(-1) !== output) {
    expect(way.at(-1)!.next).toHaveLength(1)
    way.push(way.at(-1)!.next[0])
  }
  return way.slice(0, -1)
}
function expectCourse(param: ReturnType<typeof createParam>, values: number[], seconds: number) {
  expect(param.setValueAtTime.mock.calls).toEqual([[values[0], START]])
  const ramps = param.linearRampToValueAtTime.mock.calls as [number, number][]
  expect(ramps).toHaveLength(31)
  ramps.forEach(([value, time], i) => {
    expect(value).toBeCloseTo(values[i + 1])
    expect(time).toBeCloseTo(START + ((i + 1) / 31) * seconds)
  })
}

beforeEach(() => { vi.useFakeTimers() })
afterEach(() => { vi.useRealTimers() })

// The part that is heard of the file: from 1 s to 4 s, twice as fast
for (const [name, cue, seconds] of [
  ['a file', { file: file({ trajectory, pan: 0.5 }) }, 1.5],
  ['a code', { code: 'b1', seconds: 6, trajectory }, 6]
] as const) {
  it(`takes ${name} through its points, from its start to its end`, async () => {
    const { play, output, say } = setUp()
    const way = wayOf(await play(cue), output)
    const at = way.findIndex(({ kind }) => kind === 'BiquadFilter')
    const [filter, panner, level] = way.slice(at)
    expect(way.map(({ kind }) => kind)).not.toContain('StereoPanner')
    expect([panner.kind, level.kind]).toEqual(['Panner', 'Gain'])
    expect(filter.type).toBe('lowpass')
    expect(filter.param('Q').value).toBe(-3)
    expect(panner).toMatchObject({
      panningModel: 'HRTF', distanceModel: 'inverse', refDistance: 1, maxDistance: 20, rolloffFactor: 0.85, channelCount: 1, channelCountMode: 'explicit'
    })
    expectCourse(filter.param('frequency'), trajectory.map(({ airCutoffHz }) => Math.min(RATE / 2, airCutoffHz)), seconds)
    expectCourse(panner.param('positionX'), trajectory.map(({ x }) => x), seconds)
    expectCourse(panner.param('positionY'), trajectory.map(({ y }) => y), seconds)
    expectCourse(panner.param('positionZ'), trajectory.map(({ z }) => z), seconds)
    expectCourse(level.param('gain'), trajectory.map(({ gainCompensation }) => gainCompensation), seconds)

    for (const node of [filter, panner, level]) expect(node.disconnect).not.toHaveBeenCalled()
    await vi.advanceTimersByTimeAsync(seconds * 1000 + 100)
    expect(say).toHaveBeenLastCalledWith({ type: 'ended', id: 'x' })
    for (const node of [filter, panner, level]) expect(node.disconnect).toHaveBeenCalledOnce()
  })

  it(`lets go of ${name} that is stopped`, async () => {
    const { play, player, output } = setUp()
    const way = wayOf(await play(cue), output)
    player.stop('x')
    await vi.advanceTimersByTimeAsync(200)
    const at = way.findIndex(({ kind }) => kind === 'BiquadFilter')
    for (const node of way.slice(at)) expect(node.disconnect).toHaveBeenCalledOnce()
  })
}

it('follows the points of the code when the file cannot be read', async () => {
  const { play, output, nodes } = setUp((context) => { context.decodeAudioData = async () => { throw new Error('format') } })
  await play({ file: file(), code: 'b1', seconds: 6, trajectory })
  const filter = nodes.find(({ kind }) => kind === 'BiquadFilter')!
  expect(wayOf(filter, output).map(({ kind }) => kind)).toEqual(['BiquadFilter', 'Panner', 'Gain'])
})

const flatGains = trajectory.map(({ x, y, z, gainCompensation }) => gainCompensation / (1 + 0.85 * (Math.max(1, Math.hypot(x, y, z)) - 1)))

it.each<[string, (context: Record<string, unknown>) => void]>([
  ['has no panner', (context) => { delete context.createPanner }],
  ['refuses it', (context) => { context.createPanner = () => { throw new Error('no') } }],
  ['has one without parameters', (context) => { context.createPanner = () => new FakeNode('Panner') }]
])('keeps the side and the level in a browser that %s', async (_name, change) => {
  const { play, output } = setUp(change)
  const [filter, sides, level] = wayOf(await play({ file: file({ trajectory }) }), output).slice(-4)
  expect([filter.kind, sides.kind, level.kind]).toEqual(['BiquadFilter', 'StereoPanner', 'Gain'])
  expectCourse(sides.param('pan'), trajectory.map(({ x, z }) => x / Math.max(0.001, Math.hypot(x, z))), 1.5)
  expectCourse(level.param('gain'), flatGains, 1.5)
})

it('keeps the level in a browser without any panner', async () => {
  const { play, output } = setUp((context) => {
    delete context.createPanner
    delete context.createStereoPanner
  })
  const [filter, level] = wayOf(await play({ code: 'b1', seconds: 6, trajectory }), output).slice(1)
  expect([filter.kind, level.kind]).toEqual(['BiquadFilter', 'Gain'])
  expectCourse(level.param('gain'), flatGains, 6)
})

it('adds nothing to a sound without points', async () => {
  const still = setUp()
  await still.play({ file: file({ pan: 0.5 }) })
  expect(still.nodes.map(({ kind }) => kind).sort()).toEqual(['BufferSource', 'Gain', 'Gain', 'Gain', 'StereoPanner'])
  const code = setUp()
  await code.play({ code: 'b1', seconds: 6 })
  expect(code.nodes.map(({ kind }) => kind)).toEqual(['Gain'])
})
