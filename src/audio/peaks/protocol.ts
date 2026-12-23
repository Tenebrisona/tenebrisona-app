/** Messages between the editor and the worker that reads its file. */
export type WorkerRequest =
  | { type: 'open'; url: string }
  | { type: 'peaks'; count: number }
  | { type: 'play'; id: number; from: number; end: number; ahead: number }
  | { type: 'more'; id: number }
  | { type: 'stop'; id: number }

export type WorkerReply =
  | { type: 'reading'; progress: number }
  | { type: 'opened'; duration: number }
  | { type: 'peaks'; peaks: Float32Array<ArrayBuffer>; progress: number }
  | { type: 'chunk'; id: number; time: number; planes: Float32Array[]; sampleRate: number }
  | { type: 'streamEnd'; id: number }
  | { type: 'failed'; request: WorkerRequest['type']; message: string }
