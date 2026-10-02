import { createVoiceChain } from './voice-chain'
import type { ChainParams, Voice } from './voice-presets'

/** Of a block, as ITU-R BS.1770 defines. */
export const BLOCK_SECONDS = 0.4
const OFFSET_DB = -0.691
/** What the reference voice has, about the level of speech in a microphone. */
export const MICROPHONE_LUFS = -38
const REFERENCE_RATE = 48_000
/** The leveler takes this long to settle. */
const SETTLE_SECONDS = 0.8
const MEASURED_SECONDS = 1.6
/** Long echoes add up for a while. Past this, the difference is small. */
const MAX_ECHO_SECONDS = 4
const MAX_LEVEL = 16

/** From a power after the filters of `weigh`. */
export const toDb = (power: number): number => OFFSET_DB + 10 * Math.log10(power)

/** The two filters of BS.1770: what the head adds, and the lows that the ear hardly hears. */
function weigh(ctx: BaseAudioContext, input: AudioNode): AudioNode {
  return input
    .connect(new BiquadFilterNode(ctx, { type: 'highshelf', frequency: 1682, gain: 4 }))
    .connect(new BiquadFilterNode(ctx, { type: 'highpass', frequency: 38, Q: -6.02 }))
}

/** Reads the loudness of the last 0.4 s, in LUFS. -Infinity is silence. */
export function createLoudnessMeter(ctx: BaseAudioContext, input: AudioNode): () => number {
  // The voice is mono until the echo: without this, its loudness would change with the number of channels
  const stereo = new GainNode(ctx, { channelCount: 2, channelCountMode: 'explicit' })
  const splitter = new ChannelSplitterNode(ctx, { numberOfOutputs: 2 })
  weigh(ctx, input.connect(stereo)).connect(splitter)
  const sides = [0, 1].map((channel) => {
    const analyser = new AnalyserNode(ctx, { fftSize: 32_768 })
    splitter.connect(analyser, channel)
    return analyser
  })
  const samples = new Float32Array(32_768)
  const length = Math.min(samples.length, Math.round(BLOCK_SECONDS * ctx.sampleRate))
  return () => {
    let power = 0
    for (const side of sides) {
      side.getFloatTimeDomainData(samples)
      for (let i = samples.length - length; i < samples.length; i++) power += samples[i] ** 2
    }
    return toDb(power / length)
  }
}

/** Something like a voice that reads: a low buzz with the resonances of a throat, in syllables. */
function createReference(ctx: BaseAudioContext, seconds: number): AudioNode {
  const buzz = new OscillatorNode(ctx, { type: 'sawtooth', frequency: 130 })
  const melody = new OscillatorNode(ctx, { frequency: 0.7 })
  melody.connect(new GainNode(ctx, { gain: 20 })).connect(buzz.frequency)
  let throat: AudioNode = buzz
  for (const [frequency, gain] of [[500, 9], [1500, 5], [2500, 5]]) {
    throat = throat.connect(new BiquadFilterNode(ctx, { type: 'peaking', frequency, Q: 2, gain }))
  }
  // The filters and the syllables together give back about what the sawtooth lacks to be at full scale
  const syllables = new GainNode(ctx, { gain: 0 })
  const peak = 10 ** ((MICROPHONE_LUFS + 4) / 20)
  for (let time = 0; time < seconds; time += 0.25) {
    syllables.gain.setTargetAtTime(peak, time, 0.02).setTargetAtTime(peak / 8, time + 0.17, 0.02)
  }
  buzz.start()
  melody.start()
  // Average speech falls about 16 dB from the band of 500 Hz to the one of 4 kHz (Byrne, 1994), and this comes close
  return throat.connect(new BiquadFilterNode(ctx, { type: 'lowpass', frequency: 6000, Q: -3 })).connect(syllables)
}

function echoSeconds({ reverbAmount, echoDelay, echoFeedback = 0 }: ChainParams): number {
  if (reverbAmount === 0 || echoFeedback === 0) return 0
  return Math.min(MAX_ECHO_SECONDS, (echoDelay * Math.log(0.1)) / Math.log(echoFeedback))
}

/** How loud speech comes out of the chain, in LUFS. It renders away from the speakers, much faster than it would play. */
export async function measureLoudness(params: ChainParams): Promise<number> {
  const from = SETTLE_SECONDS + echoSeconds(params)
  const seconds = from + MEASURED_SECONDS
  const ctx = new OfflineAudioContext(2, Math.ceil(seconds * REFERENCE_RATE), REFERENCE_RATE)
  const chain = createVoiceChain(ctx, params)
  createReference(ctx, seconds).connect(chain.input)
  weigh(ctx, chain.output).connect(ctx.destination)
  const buffer = await ctx.startRendering()
  let power = 0
  for (const channel of [0, 1]) {
    const samples = buffer.getChannelData(channel).subarray(Math.round(from * REFERENCE_RATE))
    power += samples.reduce((sum, x) => sum + x * x, 0) / samples.length
  }
  return toDb(power)
}

/** By parameters: the target and the gain change the level, not the measurement. */
const measured = new Map<string, number>()
/** One for each step of a slider that rested; more than a night of editing. */
const MAX_MEASURED = 500

/** The level that takes this voice to its target, or null while it was not measured. */
export function levelOf({ params, custom }: Voice): number | null {
  if (!custom) return params.level ?? 1
  const loudness = measured.get(JSON.stringify(params))
  if (loudness === undefined) return null
  return Math.min(MAX_LEVEL, 10 ** ((custom.target_lufs - loudness) / 20)) * custom.output_gain
}

export async function measureVoice({ params }: Voice): Promise<void> {
  const loudness = await measureLoudness(params)
  if (!Number.isFinite(loudness)) throw new Error(`The loudness of the voice is ${loudness}`)
  if (measured.size >= MAX_MEASURED) measured.clear()
  measured.set(JSON.stringify(params), loudness)
}
