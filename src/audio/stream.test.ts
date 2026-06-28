import { afterEach, expect, it, vi } from 'vitest'
import { FakeWorkletNode } from './testing/fake-audio-context'
import { FakeLibrary } from './testing/fake-media'
import { loadAudio, settle, unloadAudio } from './testing/load-audio'
import type { Asset } from '../shared/types/investigation.types'

afterEach(() => {
  unloadAudio()
  vi.restoreAllMocks()
})

const RAIN: Asset = {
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
