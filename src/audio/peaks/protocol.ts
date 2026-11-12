export interface OpenedFile {
  duration: number
  sampleRate: number
  /** Any stretch of the file is a file by itself. */
  hasStretches: boolean
}

export interface Stretch {
  data: ArrayBuffer
  /** Where in the file its first sample is. */
  time: number
}

/** Messages between the editor and the worker that reads its file. */
export type WorkerRequest =
  | { type: 'open'; url: string; seekIndexUrl: string }
  | { type: 'peaks'; count: number }
  | { type: 'stretch'; id: number; from: number; to: number }
  | { type: 'play'; id: number; from: number; end: number; ahead: number }
  | { type: 'more'; id: number }
  | { type: 'stop'; id: number }

export type WorkerReply =
  | { type: 'reading'; progress: number }
  /** `newIndex` is only there after a file was read whole, to be kept. */
  | ({ type: 'opened'; newIndex: ArrayBuffer | null } & OpenedFile)
  | { type: 'peaks'; peaks: Float32Array<ArrayBuffer>; progress: number }
  /** Null when it could not be read. */
  | { type: 'stretch'; id: number; stretch: Stretch | null }
  | { type: 'chunk'; id: number; time: number; planes: Float32Array[]; sampleRate: number }
  | { type: 'streamEnd'; id: number }
  | { type: 'failed'; request: WorkerRequest['type']; message: string }
