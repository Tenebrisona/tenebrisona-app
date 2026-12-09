import { AudioEngine } from '../AudioEngine'
import { assertEffectLength } from '../effect-limit'
import { assetUrl } from '../../shared/local-audio'
import { resolveTrim } from '../../shared/trim'
import type { Asset } from '../../shared/types/investigation.types'
import type { Analysis, AnalysisInput } from './analyze'
import { firstSoundOf, keepEvery, middleOf, reductionFor } from './excerpt'

export interface AssetAnalysis extends Analysis {
  /** Where the silence at the beginning of the file ends. */
  first_sound_ms: number | null
}

/** Q of each stage of an 8th-order Butterworth filter, in dB as Web Audio wants. */
const FILTER_STAGES = [0.51, 0.6, 0.9, 2.56].map((q) => 20 * Math.log10(q))

/**
 * Finds the tempo and key of what is heard of an asset, and where its file starts to sound. Everything heavy runs
 * outside the main thread. Throws EffectTooLongError when the file is too long
 * to be decoded, and the reason of the signal when it is aborted.
 */
export async function analyzeAsset(asset: Asset, signal: AbortSignal): Promise<AssetAnalysis> {
  await assertEffectLength(assetUrl(asset.id))
  signal.throwIfAborted()
  const { input, first_sound_ms } = await extractMono(asset)
  signal.throwIfAborted()
  return { ...(await runWorker(input, signal)), first_sound_ms }
}

/** Decodes the file and keeps only a short mono excerpt, so the rest can leave the memory. */
async function extractMono(asset: Asset): Promise<{ input: AnalysisInput; first_sound_ms: number | null }> {
  const buffer = await AudioEngine.decodeAsset(asset.id)
  const firstSound = firstSoundOf(Array.from({ length: buffer.numberOfChannels }, (_, i) => buffer.getChannelData(i)), buffer.sampleRate)
  const { start, end } = middleOf(resolveTrim(asset, buffer.duration))
  const step = reductionFor(buffer.sampleRate)
  const length = Math.max(1, Math.floor((end - start) * buffer.sampleRate))

  const offline = new OfflineAudioContext(1, length, buffer.sampleRate)
  const source = new AudioBufferSourceNode(offline, { buffer })
  let tail: AudioNode = source
  if (step > 1) {
    // Without this, high sounds would fold into false low notes
    const frequency = (0.38 * buffer.sampleRate) / step
    for (const Q of FILTER_STAGES) tail = tail.connect(new BiquadFilterNode(offline, { type: 'lowpass', frequency, Q }))
  }
  tail.connect(offline.destination)
  source.start(0, start)
  const mono = await offline.startRendering()
  return {
    input: { samples: keepEvery(mono.getChannelData(0), step), sampleRate: buffer.sampleRate / step },
    first_sound_ms: firstSound === null ? null : Math.round(firstSound * 1000)
  }
}

function runWorker(input: AnalysisInput, signal: AbortSignal): Promise<Analysis> {
  return new Promise<Analysis>((resolve, reject) => {
    const worker = new Worker(new URL('./analysis.worker.ts', import.meta.url), { type: 'module' })
    const settle = (action: () => void) => {
      signal.removeEventListener('abort', abort)
      worker.terminate()
      action()
    }
    const abort = () => settle(() => reject(signal.reason))
    signal.addEventListener('abort', abort)
    worker.onmessage = ({ data }: MessageEvent<Analysis>) => settle(() => resolve(data))
    worker.onerror = (event) => settle(() => reject(new Error(event.message || 'The analysis worker did not load')))
    worker.postMessage(input, [input.samples.buffer])
  })
}
