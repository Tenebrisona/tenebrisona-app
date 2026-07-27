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

/** A loop of 60 s, with the times that the splicer would tell. */
async function startLoop(duration = 60) {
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
  await AssetPlayer.startLoop(RAIN)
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
