import { assetUrl, seekIndexUrl } from '../../shared/local-audio'
import { drawStretches } from './draw-stretches'
import type { OpenedFile, Stretch, WorkerReply, WorkerRequest } from './protocol'

/** One playback. Neither function touches a newer one. */
export interface Reading {
  more: () => void
  stop: () => void
}

export type Chunk = Extract<WorkerReply, { type: 'chunk' }>

interface Waiting {
  resolve: (value: never) => void
  reject: (error: unknown) => void
}

/** One file, read in a worker for the editor or for a loop of the session. `close` cancels whatever it is doing. */
export class FileScan {
  private readonly worker = new Worker(new URL('./peaks.worker.ts', import.meta.url), { type: 'module' })
  private opening: (Waiting & { onProgress: (progress: number) => void }) | null = null
  private drawing: (Waiting & { onPeaks: (peaks: Float32Array, progress: number) => void }) | null = null
  private playing: { id: number; onChunk: (chunk: Chunk) => void; onEnd: () => void; onError: () => void } | null = null
  private streams = 0
  private id = 0
  /** Null until it is open. */
  private opened: OpenedFile | null = null
  private readonly stretches = new Map<number, Waiting>()
  private asked = 0
  /** The worker is gone: it answers nothing more. */
  private failure: unknown = null

  constructor() {
    this.worker.onmessage = ({ data }: MessageEvent<WorkerReply>) => this.receive(data)
    this.worker.onerror = (event) => this.fail(new Error(event.message || 'The worker that reads files did not load'))
  }

  /** Finds the duration by reading the file, which for an MP3 or an AAC is only done the first time. Rejects when it has no audio this can read. */
  open(id: number, onProgress: (progress: number) => void = () => {}): Promise<number> {
    return new Promise((resolve, reject) => {
      this.id = id
      this.opening = { resolve, reject, onProgress }
      this.send({ type: 'open', url: assetUrl(id), seekIndexUrl: seekIndexUrl(id) })
    })
  }

  /** Call after `open`. */
  get duration(): number {
    return this.opened!.duration
  }

  /** Call after `open`. */
  async peaks(count: number, onPeaks: (peaks: Float32Array, progress: number) => void): Promise<void> {
    if (this.opened?.hasStretches && (await drawStretches(this, this.opened, count, onPeaks))) return
    return new Promise((resolve, reject) => {
      this.drawing = { resolve, reject, onPeaks }
      this.send({ type: 'peaks', count })
    })
  }

  /** The bytes of a part of the file, for the browser to decode as if it were a file. */
  stretch(from: number, to: number): Promise<Stretch> {
    return new Promise((resolve, reject) => {
      if (this.failure) return reject(this.failure)
      const id = ++this.asked
      this.stretches.set(id, { resolve, reject })
      this.send({ type: 'stretch', id, from, to })
    })
  }

  /** Sends the pieces of [from, end). Only one stream at a time: a new one replaces the last. */
  play(from: number, end: number, ahead: number, handlers: Omit<NonNullable<FileScan['playing']>, 'id'>): Reading {
    const id = ++this.streams
    this.playing = { id, ...handlers }
    this.send({ type: 'play', id, from, end, ahead })
    return {
      more: () => this.send({ type: 'more', id }),
      stop: () => {
        if (this.playing?.id === id) this.playing = null
        this.send({ type: 'stop', id })
      }
    }
  }

  close(): void {
    this.fail(new DOMException('The file was closed', 'AbortError'))
    this.worker.terminate()
  }

  private send(request: WorkerRequest): void {
    this.worker.postMessage(request)
  }

  private fail(error: unknown): void {
    this.failure = error
    this.opening?.reject(error)
    this.drawing?.reject(error)
    for (const { reject } of this.stretches.values()) reject(error)
    this.stretches.clear()
    this.opening = this.drawing = this.playing = null
  }

  private receive(reply: WorkerReply): void {
    if (reply.type === 'reading') this.opening?.onProgress(reply.progress)
    else if (reply.type === 'opened') {
      this.opened = reply
      if (reply.newIndex) window.api.saveSeekIndex(this.id, reply.newIndex).catch((error) => console.warn('[FileScan]', error))
      this.opening?.resolve(reply.duration as never)
      this.opening = null
    } else if (reply.type === 'peaks') {
      this.drawing?.onPeaks(reply.peaks, reply.progress)
      if (reply.progress < 1) return
      this.drawing?.resolve(undefined as never)
      this.drawing = null
    } else if (reply.type === 'stretch') {
      const waiting = this.stretches.get(reply.id)
      this.stretches.delete(reply.id)
      if (reply.stretch) waiting?.resolve(reply.stretch as never)
      else waiting?.reject(new Error('The file could not be read'))
    } else if (reply.type === 'chunk') {
      if (reply.id === this.playing?.id) this.playing.onChunk(reply)
    } else if (reply.type === 'streamEnd') {
      if (reply.id === this.playing?.id) this.playing.onEnd()
    } else if (reply.request === 'open') {
      this.opening?.reject(new Error(reply.message))
      this.opening = null
    } else if (reply.request === 'peaks') {
      this.drawing?.reject(new Error(reply.message))
      this.drawing = null
    } else {
      console.error('[FileScan]', reply.message)
      this.playing?.onError()
    }
  }
}
