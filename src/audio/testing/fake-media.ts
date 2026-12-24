import { vi } from 'vitest'
import { FakeBuffer } from './fake-audio-context'
import type { FakeAudioContext } from './fake-audio-context'
import { parseAssetUrl } from '../../shared/local-audio'

interface FakeFile {
  duration: number
  /** Reading waits for this. */
  ready?: Promise<void>
}

/** A media element that reads its files from the library below. */
class FakeAudioElement extends EventTarget {
  static library: FakeLibrary
  loop = false
  paused = true
  currentTime = 0
  duration = NaN
  readyState = 0
  readonly HAVE_ENOUGH_DATA = 4
  error: { code: number } | null = null
  defaultPlaybackRate = 1
  preservesPitch = true
  crossOrigin = ''
  preload = ''
  private url = ''

  get src(): string {
    return this.url
  }

  set src(url: string) {
    this.url = url
    this.readyState = 0
    this.error = null
    FakeAudioElement.library.open.add(this)
    void FakeAudioElement.library.read(url).then(
      ({ duration }) => {
        if (this.url !== url) return
        this.duration = duration
        this.dispatchEvent(new Event('loadedmetadata'))
        if (FakeAudioElement.library.isSlowToDecode) return
        this.decodeEnough()
      },
      () => {
        if (this.url !== url) return
        this.error = { code: 4 }
        this.dispatchEvent(new Event('error'))
      }
    )
  }

  /** It has decoded enough to play without a stop. */
  decodeEnough(): void {
    this.readyState = this.HAVE_ENOUGH_DATA
    this.dispatchEvent(new Event('canplaythrough'))
  }

  async play(): Promise<void> {
    this.paused = false
    await FakeAudioElement.library.read(this.url)
    if (this.paused) throw new DOMException('Interrupted', 'AbortError')
  }

  pause(): void {
    this.paused = true
  }

  removeAttribute(): void {
    this.url = ''
    FakeAudioElement.library.open.delete(this)
  }

  load(): void {}
}

/** The imported files, by asset id. Install it after `loadAudio`. */
export class FakeLibrary {
  readonly files = new Map<number, FakeFile>()
  /** The sounds that come with the app, by URL. */
  readonly recordings = new Map<string, FakeFile>()
  /** Media elements that still hold a file. */
  readonly open = new Set<FakeAudioElement>()
  /** Ids in the order they were decoded. */
  readonly decoded: number[] = []
  /** Files open, but nothing is ready to be heard before `decodeEnough`. */
  isSlowToDecode = false

  constructor(ctx: FakeAudioContext) {
    FakeAudioElement.library = this
    vi.stubGlobal('Audio', FakeAudioElement)
    vi.stubGlobal('fetch', async (url: string) => {
      const { duration } = await this.read(url)
      this.decoded.push(parseAssetUrl(url)!)
      return { ok: true, arrayBuffer: async () => duration }
    })
    Reflect.set(ctx, 'decodeAudioData', async (duration: number) =>
      new FakeBuffer({ length: duration * ctx.sampleRate, sampleRate: ctx.sampleRate })
    )
  }

  async read(url: string): Promise<FakeFile> {
    const file = this.recordings.get(url) ?? this.files.get(parseAssetUrl(url) ?? 0)
    if (!file) throw new Error('missing file')
    await file.ready
    return file
  }

  /** Makes a file wait. The result lets it go. */
  hold(id: number): () => void {
    let release = () => {}
    this.files.get(id)!.ready = new Promise((resolve) => {
      release = resolve
    })
    return () => release()
  }
}
