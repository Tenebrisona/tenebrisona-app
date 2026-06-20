import { assetUrl } from '../../shared/local-audio'
import type { WorkerReply, WorkerRequest } from './protocol'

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

/** The file of one editor, read in a worker. `close` cancels whatever it is doing. */
export class FileScan {
  private readonly worker = new Worker(new URL('./peaks.worker.ts', import.meta.url), { type: 'module' })
  private opening: (Waiting & { onProgress: (progress: number) => void }) | null = null
  private drawing: (Waiting & { onPeaks: (peaks: Float32Array, progress: number) => void }) | null = null
  private playing: { id: number; onChunk: (chunk: Chunk) => void; onEnd: () => void; onError: () => void } | null = null
  private streams = 0

  constructor() {
    this.worker.onmessage = ({ data }: MessageEvent<WorkerReply>) => this.receive(data)
    this.worker.onerror = (event) => this.fail(new Error(event.message || 'The worker that reads files did not load'))
  }

  /** Finds the duration by reading the file. Rejects when it has no audio this can read. */
  open(id: number, onProgress: (progress: number) => void): Promise<number> {
    return new Promise((resolve, reject) => {
      this.opening = { resolve, reject, onProgress }
      this.send({ type: 'open', url: assetUrl(id) })
    })
  }

  /** Call after `open`. */
  peaks(count: number, onPeaks: (peaks: Float32Array, progress: number) => void): Promise<void> {
    return new Promise((resolve, reject) => {
      this.drawing = { resolve, reject, onPeaks }
      this.send({ type: 'peaks', count })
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
    this.opening?.reject(error)
    this.drawing?.reject(error)
    this.opening = this.drawing = this.playing = null
  }

  private receive(reply: WorkerReply): void {
    if (reply.type === 'reading') this.opening?.onProgress(reply.progress)
    else if (reply.type === 'opened') {
      this.opening?.resolve(reply.duration as never)
      this.opening = null
    } else if (reply.type === 'peaks') {
      this.drawing?.onPeaks(reply.peaks, reply.progress)
      if (reply.progress < 1) return
      this.drawing?.resolve(undefined as never)
      this.drawing = null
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
