import { AudioEngine } from '../AudioEngine'
import { assertEffectLength } from '../effect-limit'
import { assetUrl } from '../../shared/local-audio'
import { resolveTrim } from '../../shared/trim'
import type { Asset } from '../../shared/types/investigation.types'
import type { Analysis, AnalysisInput } from './analyze'
import { keepEvery, middleOf, reductionFor } from './excerpt'

/** Q of each stage of an 8th-order Butterworth filter, in dB as Web Audio wants. */
const FILTER_STAGES = [0.51, 0.6, 0.9, 2.56].map((q) => 20 * Math.log10(q))

/**
 * Finds the tempo and key of what is heard of an asset. Everything heavy runs
 * outside the main thread. Throws EffectTooLongError when the file is too long
 * to be decoded, and the reason of the signal when it is aborted.
 */
export async function analyzeAsset(asset: Asset, signal: AbortSignal): Promise<Analysis> {
  await assertEffectLength(assetUrl(asset.id))
  signal.throwIfAborted()
  const input = await extractMono(asset)
  signal.throwIfAborted()
  return runWorker(input, signal)
}

/** Decodes the file and keeps only a short mono excerpt, so the rest can leave the memory. */
async function extractMono(asset: Asset): Promise<AnalysisInput> {
  const buffer = await AudioEngine.decodeAsset(asset.id)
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
  return { samples: keepEvery(mono.getChannelData(0), step), sampleRate: buffer.sampleRate / step }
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
