import { afterEach, expect, it, vi } from 'vitest'
import { loadAudio, unloadAudio } from './testing/load-audio'
import type { Asset } from '../shared/types/investigation.types'
import { NEW_ASSET } from '../shared/testing/new-asset'

/** A long file whose pieces are read by the test. */
const stream = vi.hoisted(() => ({ callbacks: null as { onStart: () => void; onError: () => void } | null }))
vi.mock('./peaks/FileScan', () => ({
  FileScan: class {
    duration = 700
    open = async () => 700
    peaks = async () => {}
    close = () => {}
  }
}))
vi.mock('./peaks/stream-playback', () => ({
  playStream: (_scan: unknown, _range: unknown, _destination: unknown, callbacks: NonNullable<typeof stream.callbacks>) => {
    stream.callbacks = callbacks
    return { position: () => 5, stop: () => {} }
  }
}))

afterEach(() => {
  stream.callbacks = null
  unloadAudio()
})

const LONG: Asset = {
  ...NEW_ASSET,
  id: 1, type: 'ambience', title: 'Long', file_path: 'long.mp3', spotify_uri: null, volume: 1,
  start_ms: 0, end_ms: null, bpm: null, key: null, tags: [], missing_flag: 0, file_size: null, credit: null
}

async function play() {
  await loadAudio()
  const { AssetPreview } = await import('./AssetPreview')
  await AssetPreview.open(LONG, () => {})
  const playing = AssetPreview.play(LONG)
  await vi.waitFor(() => expect(stream.callbacks).not.toBeNull())
  return { AssetPreview, playing, callbacks: stream.callbacks! }
}

it('says that a long file cannot be played when it fails before it is heard', async () => {
  const { AssetPreview, playing, callbacks } = await play()
  callbacks.onError()
  await expect(playing).rejects.toThrow('cannot be played')
  expect(AssetPreview.position()).toBeNull()
})

it('ends the preview when a long file fails later', async () => {
  const { AssetPreview, playing, callbacks } = await play()
  callbacks.onStart()
  await playing
  expect(AssetPreview.position()).toBe(5)
  callbacks.onError()
  expect(AssetPreview.position()).toBeNull()
})

it('changes a draft while it plays, and starts a stream again only when its speed changes', async () => {
  const { AssetPreview, playing, callbacks } = await play()
  callbacks.onStart()
  await playing
  AssetPreview.update({ ...LONG, pan: 0.5, volume: 0.3 })
  await vi.advanceTimersByTimeAsync(500)
  expect(stream.callbacks).toBe(callbacks)
  AssetPreview.update({ ...LONG, pitch_semitones: 3 })
  AssetPreview.update({ ...LONG, pitch_semitones: 5 })
  await vi.advanceTimersByTimeAsync(100)
  expect(stream.callbacks).toBe(callbacks)
  await vi.advanceTimersByTimeAsync(100)
  expect(stream.callbacks).not.toBe(callbacks)
  // The old one is heard until the new one is ready
  expect(AssetPreview.position()).toBe(5)
  stream.callbacks!.onStart()
  await vi.advanceTimersByTimeAsync(100)
  expect(AssetPreview.position()).toBe(5)
  AssetPreview.stop()
  expect(AssetPreview.position()).toBeNull()
})

it('does not start a stream again after it is stopped', async () => {
  const { AssetPreview, playing, callbacks } = await play()
  callbacks.onStart()
  await playing
  AssetPreview.update({ ...LONG, pitch_semitones: 3 })
  AssetPreview.stop()
  await vi.advanceTimersByTimeAsync(500)
  expect(stream.callbacks).toBe(callbacks)
})
