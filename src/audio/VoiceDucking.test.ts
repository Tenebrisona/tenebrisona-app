import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { loadAudio, settle, unloadAudio } from './testing/load-audio'
import type { LoadedAudio } from './testing/load-audio'
import { FakeDelay, FakeExternalSource, FakeGain, levelBetween } from './testing/fake-audio-context'
import type { FakeNode } from './testing/fake-audio-context'
import type { SessionSoundState } from './SessionAudio'

// What the nodes do to a signal is measured in the real browser, by e2e/ducking.e2e.mjs

let audio: LoadedAudio
let voice: typeof import('./VoiceModulator').VoiceModulator
let store: typeof import('./voice-ducking.store')
const api = { getSettings: vi.fn(), updateSettings: vi.fn() }

beforeEach(async () => {
  audio = await loadAudio()
  voice = (await import('./VoiceModulator')).VoiceModulator
  store = await import('./voice-ducking.store')
  vi.stubGlobal('navigator', { mediaDevices: { getUserMedia: async () => ({ getTracks: () => [] }) } })
  vi.stubGlobal('window', { api })
  vi.spyOn(console, 'error').mockImplementation(() => {})
  api.getSettings.mockReset()
  api.updateSettings.mockReset().mockResolvedValue(undefined)
})
afterEach(() => {
  unloadAudio()
  vi.restoreAllMocks()
})

/** Whether a signal from here arrives at this parameter, by any way. */
function reaches(from: FakeNode, param: unknown): boolean {
  const seen = new Set<unknown>([from])
  for (const node of seen) {
    if (node === param) return true
    if (node && typeof node === 'object' && 'outputs' in node) (node as FakeNode).outputs.forEach((next) => seen.add(next))
  }
  return false
}

/** Whether a signal from here can move the volume of this bus. */
function controls(from: FakeNode, bus: 'ambientBus' | 'sfxBus' | 'madnessBus' | 'voiceBus'): boolean {
  const gains = new Set<unknown>()
  const inSeries = (node: FakeNode) => {
    if (node === audio.bus.masterOutput) return
    if (node instanceof FakeGain) gains.add(node.gain)
  }
  // The effects in series are the nodes that end in the general volume
  const walk = (node: FakeNode, path: FakeNode[]): void => {
    if (node === audio.bus.masterOutput) return path.forEach(inSeries)
    if (path.includes(node)) return
    for (const next of node.outputs) if ('outputs' in next) walk(next, [...path, node])
  }
  walk(audio.bus[bus], [])
  const seen = new Set<unknown>([from])
  for (const node of seen) {
    if (gains.has(node)) return true
    if (node && typeof node === 'object' && 'outputs' in node) (node as FakeNode).outputs.forEach((next) => seen.add(next))
  }
  return false
}
const microphone = () => audio.ctx.nodes.filter((node) => node instanceof FakeExternalSource).at(-1)!

it('lets the microphone move only the volume of the ambientBus, and nothing once it is closed', async () => {
  await voice.start()
  const source = microphone()
  expect(controls(source, 'ambientBus')).toBe(true)
  expect(controls(source, 'sfxBus')).toBe(false)
  expect(controls(source, 'madnessBus')).toBe(false)
  voice.stop()
  audio.advance(0.1)
  expect(controls(source, 'ambientBus')).toBe(false)
})

it('lets the microphone move the layers of the Mythos, before the bus of the effects', async () => {
  const { mythosLayers } = await import('./MythosLayers')
  const layers = mythosLayers as unknown as FakeGain
  expect([...layers.outputs]).toEqual([audio.bus.sfxBus])
  await voice.start()
  expect(reaches(microphone(), layers.gain)).toBe(true)
  // The detector hears them after this gain: a loop, which needs a delay to work in the browser
  const way = audio.ctx.nodes.filter((node) => node.outputs.has(layers.gain))
  expect(way).toHaveLength(1)
  expect(way[0]).toBeInstanceOf(FakeDelay)
  voice.stop()
  audio.advance(0.1)
  expect(layers.gain.value).toBe(1)
})

it('lets the microphone move the loops of a chase, before the bus of the madness', async () => {
  const { chaseLayers } = await import('./ChaseAudio')
  const layers = chaseLayers as unknown as FakeGain
  expect([...layers.outputs]).toEqual([audio.bus.madnessBus])
  await voice.start()
  expect(reaches(microphone(), layers.gain)).toBe(true)
})

it('leaves every bus as loud as before while nobody speaks', () => {
  audio.advance(1)
  for (const bus of ['ambientBus', 'sfxBus', 'voiceBus', 'madnessBus'] as const) expect(audio.level(bus)).toBe(1)
})

// The app opens the voice before the session: here VoiceDucking is loaded first too
describe('while the game silences the soundtrack', () => {
  const CALM: SessionSoundState = {
    threshold: 'normal', isScarred: false, bouts: new Map(), silentBouts: new Set(), level: 1, isVacuum: false, isPushing: false, lastPush: null
  }

  async function heardByDetector() {
    const { VoiceDucking } = await import('./VoiceDucking')
    const { music, others } = (VoiceDucking as unknown as { sidechain: Record<'music' | 'others', FakeNode> }).sidechain
    return () => ({
      ambient: levelBetween(audio.bus.ambientBus, music),
      sfx: levelBetween(audio.bus.sfxBus, others),
      madness: levelBetween(audio.bus.madnessBus, others)
    })
  }

  it.each<[string, SessionSoundState[], number, number]>([
    ['the vacuum', [{ ...CALM, isVacuum: true }], 0, 0],
    ['a failed push', [{ ...CALM, isPushing: true }, { ...CALM, lastPush: 'fail' }], 0, 1],
    ['a bout of paranoia', [{ ...CALM, bouts: new Map([[1, { kind: 'paranoia', rounds: 1 }]]) }], 0.12, 1]
  ])('the detector hears what is left of it: %s', async (_name, states, music, madness) => {
    const { SessionAudio } = await import('./SessionAudio')
    const heard = await heardByDetector()
    SessionAudio.enter(CALM)
    audio.advance(1)
    expect(heard()).toEqual({ ambient: 1, sfx: 1, madness: 1 })
    for (const state of states) {
      SessionAudio.apply(state)
      audio.advance(0.2)
    }
    expect(heard()).toEqual({ ambient: expect.closeTo(music), sfx: expect.closeTo(music), madness })
    SessionAudio.leave()
    audio.advance(5)
    expect(heard()).toEqual({ ambient: 1, sfx: 1, madness: 1 })
  })
})

it('does not build the detector again for each microphone', async () => {
  const counts: number[] = []
  for (let i = 0; i < 3; i++) {
    const before = audio.ctx.sources.size
    await voice.start()
    await settle()
    voice.stop()
    audio.advance(0.2)
    counts.push(audio.ctx.sources.size - before)
  }
  expect(counts).toEqual([0, 0, 0])
})

it('uses the saved settings, and only the changed ones are saved', async () => {
  api.getSettings.mockResolvedValue({ voiceDuckingEnabled: false, voiceDuckingThresholdDb: -30, voiceDuckingReductionDb: 12 })
  await store.loadVoiceDucking()
  expect(store.useVoiceDuckingStore.getState()).toEqual({ enabled: false, thresholdDb: -30, reductionDb: 12 })
  await store.saveVoiceDucking({ enabled: true })
  expect(api.updateSettings).toHaveBeenCalledWith({ voiceDuckingEnabled: true })
})

it('keeps the choice in use when it cannot be saved, and tells the screen', async () => {
  api.updateSettings.mockRejectedValue(new Error('disk'))
  await expect(store.saveVoiceDucking({ enabled: false })).rejects.toThrow('disk')
  expect(store.useVoiceDuckingStore.getState().enabled).toBe(false)
})
