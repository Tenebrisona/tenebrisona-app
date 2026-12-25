import { afterEach, expect, it, vi } from 'vitest'
import { FakeWorkletNode, levelBetween } from './testing/fake-audio-context'
import { FakeLibrary } from './testing/fake-media'
import { loadAudio, settle, unloadAudio } from './testing/load-audio'
import type { Asset } from '../shared/types/investigation.types'
import { NEW_ASSET } from '../shared/testing/new-asset'

afterEach(() => {
  unloadAudio()
  vi.restoreAllMocks()
})

const RAIN: Asset = {
  ...NEW_ASSET,
  id: 1, type: 'ambience', title: 'Rain', file_path: 'rain.wav', spotify_uri: null, volume: 1,
  start_ms: 0, end_ms: null, bpm: null, key: null, tags: [], missing_flag: 0, file_size: null, credit: null
}

it('does not play the file before its recording is on, and leaves the slot free if it is stopped then', async () => {
  const audio = await loadAudio()
  const library = new FakeLibrary(audio.ctx)
  library.files.set(1, { duration: 60 })
  const { streamAsset } = await import('./stream')
  const start = () => {
    const abort = new AbortController()
    const started = streamAsset(RAIN, audio.AudioEngine.bus.ambientBus, { signal: abort.signal, loops: true, onError: () => {} })
    return { abort, started }
  }

  const answer = vi.spyOn(FakeWorkletNode.prototype, 'answer').mockImplementation(() => {})
  const { abort, started } = start()
  await settle()
  const [element] = library.open
  expect(element.paused).toBe(true)
  abort.abort()
  await expect(started).rejects.toThrow()
  expect(library.open.size).toBe(0)

  answer.mockRestore()
  await start().started
  expect([...library.open]).toEqual([element])
  expect(element.paused).toBe(false)
  expect(audio.ctx.nodes.filter((node) => node instanceof FakeWorkletNode)).toHaveLength(1)
})

/** A start of a file that opens, and whose sound takes time to be decoded. */
async function startSlowly() {
  const audio = await loadAudio()
  const library = new FakeLibrary(audio.ctx)
  library.files.set(1, { duration: 60 })
  library.isSlowToDecode = true
  const { streamAsset } = await import('./stream')
  const abort = new AbortController()
  const started = streamAsset(RAIN, audio.AudioEngine.bus.ambientBus, { signal: abort.signal, loops: true, onError: () => {} })
  await settle()
  return { audio, abort, started, element: [...library.open][0] }
}

it('plays an element only when it has enough decoded, or its silences would shift the joint', async () => {
  const { element, started } = await startSlowly()
  expect(element.paused).toBe(true)
  element.decodeEnough()
  await started
  expect(element.paused).toBe(false)
})

it('plays an element that never says it is ready, a little late', async () => {
  const { audio, element, started } = await startSlowly()
  audio.advance(1.9)
  await settle()
  expect(element.paused).toBe(true)
  audio.advance(0.2)
  await started
  expect(element.paused).toBe(false)
})

it('does not play an element that was stopped while it got ready', async () => {
  const { abort, element, started } = await startSlowly()
  abort.abort()
  await expect(started).rejects.toThrow()
  element.decodeEnough()
  await settle()
  expect(element.paused).toBe(true)
})

/** A loop of 60 s, with the times that the splicer would tell. */
async function startLoop(duration = 60, asset = RAIN) {
  const audio = await loadAudio()
  const library = new FakeLibrary(audio.ctx)
  library.files.set(1, { duration })
  const { sampleRate } = audio.ctx
  const answer = FakeWorkletNode.prototype.answer
  vi.spyOn(FakeWorkletNode.prototype, 'answer').mockImplementation(function (this: FakeWorkletNode, event) {
    const frame = Math.round(audio.ctx.currentTime * sampleRate)
    answer.call(this, 'delay' in event ? { ...event, frame, end: frame + duration * sampleRate } : event)
  })
  const { AssetPlayer } = await import('./AssetPlayer')
  const failed = vi.fn()
  AssetPlayer.onLoopFailed(failed)
  await AssetPlayer.startLoop(asset)
  await settle()
  const splicer = audio.ctx.nodes.find((node) => node instanceof FakeWorkletNode)!
  /** In small steps, for the promises to run as the time goes by. */
  const wait = async (seconds: number) => {
    for (let i = 0; i < seconds * 10; i++) {
      audio.advance(0.1)
      await settle()
    }
  }
  const level = () => levelBetween(splicer, audio.bus.ambientBus)
  return { audio, library, player: AssetPlayer, failed, splicer, wait, level }
}

it('tries the next pass again while the current one plays, and goes on when the file is back', async () => {
  const { library, player, failed, splicer, wait } = await startLoop()
  const file = library.files.get(1)!
  library.files.delete(1)
  await wait(59.5)
  expect(player.getPlayingIds().has(1)).toBe(true)
  library.files.set(1, file)
  await wait(1.5)
  splicer.answer({ type: 'gap' })
  await settle()
  await wait(5)
  expect(player.getPlayingIds().has(1)).toBe(true)
  expect(failed).not.toHaveBeenCalled()
})

it('sends the next pass to the end of the introduction', async () => {
  // Shorter, it would play from memory
  const { audio, library, splicer, wait } = await startLoop(700, { ...RAIN, intro_end_ms: 20_000 })
  const sent = vi.spyOn(splicer.port, 'postMessage')
  audio.advance(685)
  await wait(14.5)
  const next = [...library.open][1]
  // With the preroll before it
  expect(next.currentTime).toBeCloseTo(19.9)
  expect(sent.mock.calls.map(([message]) => message).filter(({ type }) => type === 'play')).toMatchObject([
    { input: 1, fromStart: true, length: 680 * 8000 }
  ])
})

it('gives up only at the joint, once, with a fade, and tells who listens', async () => {
  const { library, player, failed, splicer, wait, level } = await startLoop()
  library.files.delete(1)
  await wait(60)
  expect(failed).not.toHaveBeenCalled()
  expect(level()).toBeCloseTo(1)
  splicer.answer({ type: 'gap' })
  await settle()
  expect(player.getPlayingIds().has(1)).toBe(false)
  expect(failed.mock.calls).toEqual([[RAIN]])
  await wait(0.4)
  expect(level()).toBeGreaterThan(0.3)
  await wait(1)
  expect(library.open.size).toBe(0)
})

it('fades out when the element that is heard breaks', async () => {
  const { library, failed, wait, level } = await startLoop()
  await wait(2)
  const [element] = library.open
  element.dispatchEvent(new Event('error'))
  await wait(0.4)
  expect(level()).toBeGreaterThan(0.3)
  expect(failed).toHaveBeenCalledTimes(1)
})

it('keeps a very short loop that is held while its second element still opens', async () => {
  const { audio, library, player, failed, splicer, wait } = await startLoop(0.25)
  const release = library.hold(1)
  await wait(0.3)
  splicer.answer({ type: 'held', length: 0.25 * audio.ctx.sampleRate, frame: 0 })
  await settle()
  release()
  await wait(1)
  expect(player.getPlayingIds().has(1)).toBe(true)
  expect(failed).not.toHaveBeenCalled()
})

/** A loop whose clock is 10 ms wrong in the first reading and in some of the others. */
async function startWithWrongClock() {
  const { audio, started, element } = await startSlowly()
  const node = audio.ctx.nodes.find((one) => one instanceof FakeWorkletNode) as FakeWorkletNode
  const sent = vi.spyOn(node.port, 'postMessage')
  let reading = 0
  vi.spyOn(element, 'currentTime', 'get').mockImplementation(() => audio.ctx.currentTime + (reading++ % 4 ? 0 : 0.0107))
  element.decodeEnough()
  await started
  return {
    element,
    splicer: node,
    told: (type: string) => sent.mock.calls.map(([message]) => message).filter((message) => message.type === type),
    wait: async (seconds: number) => {
      for (let i = 0; i < seconds * 20; i++) {
        audio.advance(0.05)
        await settle()
      }
    }
  }
}

it('reads the clocks again after the start of a loop, and tells the splicer the middle reading', async () => {
  const { told, wait } = await startWithWrongClock()
  expect(told('play')).toMatchObject([{ frame: -86 }])
  await wait(1)
  // The first reading and the last one, the ninth, are wrong
  expect(told('arrival')).toEqual([{ type: 'arrival', input: 0, frame: 0 }])
})

it('corrects a loop that is over before all the readings', async () => {
  const { told, wait, splicer } = await startWithWrongClock()
  await wait(0.15)
  splicer.answer({ type: 'held', length: 1000, frame: 0 })
  await wait(0.5)
  expect(told('arrival')).toEqual([{ type: 'arrival', input: 0, frame: 0 }])
})

it.each([[0.15, 1], [0.05, 0]])('with a file that ends after %s s, tells what three readings or more say', async (seconds, times) => {
  const { told, wait, element } = await startWithWrongClock()
  await wait(seconds)
  element.pause()
  await wait(0.5)
  expect(told('arrival')).toHaveLength(times)
})

it('forgets the readings from before a stall', async () => {
  const { told, wait, element } = await startWithWrongClock()
  await wait(0.2)
  element.dispatchEvent(new Event('waiting'))
  vi.spyOn(element, 'currentTime', 'get').mockImplementation(() => 0)
  element.dispatchEvent(new Event('playing'))
  await wait(1)
  expect(told('moved')).toHaveLength(1)
  expect(told('arrival')).toEqual([])
})

it('gives up a pass that is not needed anymore, though its element gets ready later', async () => {
  const { library, splicer, wait } = await startLoop()
  library.isSlowToDecode = true
  await wait(59)
  const next = [...library.open][1]
  expect(next.paused).toBe(true)
  splicer.answer({ type: 'longer', input: 0 })
  next.decodeEnough()
  await wait(1)
  expect(next.paused).toBe(true)
})

it('plays the element itself at another speed, and counts the pass in what is heard', async () => {
  const audio = await loadAudio()
  const library = new FakeLibrary(audio.ctx)
  library.files.set(1, { duration: 60 })
  const { streamAsset } = await import('./stream')
  const abort = new AbortController()
  const sent: Record<string, unknown>[] = []
  const answer = FakeWorkletNode.prototype.answer
  vi.spyOn(FakeWorkletNode.prototype, 'answer').mockImplementation(function (this: FakeWorkletNode, event) {
    const { port } = this
    const post = port.postMessage
    port.postMessage = (message) => {
      sent.push(message)
      port.postMessage = post
      post(message)
    }
    answer.call(this, event)
  })
  const ends: number[] = []
  await streamAsset({ ...RAIN, end_ms: 40_000, pitch_semitones: 12 }, audio.AudioEngine.bus.ambientBus, {
    signal: abort.signal, loops: false, onError: () => {}, onEndsAt: (time) => ends.push(time)
  })
  const [element] = library.open
  expect(element).toMatchObject({ defaultPlaybackRate: 2, preservesPitch: false })
  expect(sent.find(({ type }) => type === 'play')).toMatchObject({ speed: 2, length: 20 * audio.ctx.sampleRate })
  expect(ends.at(-1)).toBeCloseTo(20)
  // Past its declared end, the file goes on and there is no end to fade before
  audio.advance(21.5)
  expect(ends.at(-1)).toBe(Infinity)

  abort.abort()
  await streamAsset(RAIN, audio.AudioEngine.bus.ambientBus, { signal: new AbortController().signal, loops: true, onError: () => {} })
  expect(element).toMatchObject({ defaultPlaybackRate: 1, preservesPitch: true })
})
