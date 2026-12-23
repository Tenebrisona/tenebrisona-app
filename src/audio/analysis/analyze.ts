import { estimateKey } from './key'
import type { KeyEstimate } from './key'
import { estimateTempo } from './tempo'
import type { TempoEstimate } from './tempo'

/** Mono audio on its way to the worker. */
export interface AnalysisInput {
  samples: Float32Array<ArrayBuffer>
  sampleRate: number
}

/** Null means that the sound has no clear pulse or key, never a guess. */
export interface Analysis {
  tempo: TempoEstimate | null
  key: KeyEstimate | null
}

export function analyze({ samples, sampleRate }: AnalysisInput): Analysis {
  return { tempo: estimateTempo(samples, sampleRate), key: estimateKey(samples, sampleRate) }
}
