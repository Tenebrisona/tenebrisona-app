import { afterEach, expect, it, vi } from 'vitest'
import { FakeLibrary } from './testing/fake-media'
import { loadAudio, settle, unloadAudio } from './testing/load-audio'
import { NEW_ASSET } from '../shared/testing/new-asset'
import type { Asset } from '../shared/types/investigation.types'

afterEach(() => {
  unloadAudio()
  vi.doUnmock('./peaks/FileScan')
  vi.doUnmock('./peaks/play-scan')
  vi.doUnmock('./stream')
})

const RAIN: Asset = {
  ...NEW_ASSET,
  id: 1, type: 'ambience', title: 'Rain', file_path: 'rain.mp3', spotify_uri: null, volume: 1,
  start_ms: 0, end_ms: null, bpm: null, key: null, tags: [], missing_flag: 0, file_size: null, credit: null
}
const CUT = { start_ms: 60_000, end_ms: 90_000 }

/** Which way a sound was played, and the readers that were not closed. */
async function play(changes: Partial<Asset>, { duration, from, isUnreadable = false }: { duration: number; from?: number; isUnreadable?: boolean }) {
  const audio = await loadAudio()
  const ways: string[] = []
  let open = 0
  const start = (way: string) => vi.fn(async () => (ways.push(way), () => 0))
  vi.doMock('./peaks/FileScan', () => ({
    FileScan: class {
      constructor() { open++ }
      async open() {
        if (isUnreadable) throw new Error('unreadable')
        return duration
      }
      close() { open-- }
    }
  }))
  vi.doMock('./peaks/play-scan', () => ({ playScan: start('reader') }))
  vi.doMock('./stream', async (original) => ({ ...(await original<object>()), streamAsset: start('element') }))
  const library = new FakeLibrary(audio.ctx)
  library.files.set(1, { duration })
  vi.spyOn(console, 'warn').mockImplementation(() => {})
  const { startSource } = await import('./AssetSource')
  const abort = new AbortController()
  await startSource({ ...RAIN, ...changes }, audio.AudioEngine.bus.ambientBus, { signal: abort.signal, onError: () => {}, from })
  if (library.decoded.length > 0) ways.push('memory')
  const whilePlaying = open
  abort.abort()
  await settle()
  return { ways, whilePlaying, left: open }
}

it('reads a long MP3 itself when it is cut or starts in the middle, and closes the reader at the end', async () => {
  const read = { ways: ['reader'], whilePlaying: 1, left: 0 }
  expect(await play(CUT, { duration: 700 })).toEqual(read)
  expect(await play({}, { duration: 700, from: 300 })).toEqual(read)
})

it('leaves to the element what it seeks right', async () => {
  const element = { ways: ['element'], whilePlaying: 0, left: 0 }
  expect(await play({}, { duration: 700 })).toEqual(element)
  expect(await play({ file_path: 'rain.ogg', ...CUT }, { duration: 700 })).toEqual(element)
  expect(await play({ file_path: 'rain.ogg' }, { duration: 700, from: 300 })).toEqual(element)
})

it('does not decode a whole loop only because it goes on from the middle', async () => {
  expect(await play({}, { duration: 540, from: 300 })).toEqual({ ways: ['element'], whilePlaying: 0, left: 0 })
  expect((await play(CUT, { duration: 540 })).ways).toEqual(['memory'])
})

it('cuts a loop with an introduction on the sample, as one with cut points', async () => {
  const intro = { intro_end_ms: 20_000 }
  expect((await play(intro, { duration: 700 })).ways).toEqual(['reader'])
  expect((await play(intro, { duration: 540 })).ways).toEqual(['memory'])
  expect((await play({ file_path: 'rain.ogg', ...intro }, { duration: 540 })).ways).toEqual(['memory'])
  expect((await play({ file_path: 'rain.ogg', ...intro }, { duration: 700 })).ways).toEqual(['element'])
  // Outside of the file it is as none
  expect((await play({ file_path: 'rain.ogg', end_ms: null, intro_end_ms: 0 }, { duration: 540 })).ways).toEqual(['element'])
})

it('falls back to the element for a file that only the browser reads', async () => {
  expect(await play(CUT, { duration: 700, isUnreadable: true })).toEqual({ ways: ['element'], whilePlaying: 0, left: 0 })
})
