import { distortionCurve, distortionGains, echoFeedback, gateCurve, grainSweep, grainTables, rectifierCurve } from './voice-dsp'
import type { VoiceParams } from '../shared/types/audio.types'

const RAMP_SECONDS = 0.03
const FADE_SECONDS = 0.008
/** Five times the fade: what is left is below -40 dB. */
export const RELEASE_SECONDS = 0.04
const RUMBLE_HZ = 80
const OPEN_HZ = 18_000
/** Lower than this, the consonants go and nobody understands the words. */
const SUBMERGED_HZ = 1300
/** How far each bubble moves the filter, in cents, and the volume. */
const BUBBLE_CENTS = 1200
const BUBBLE_DEPTH = 0.4
/** A second, unrelated speed keeps the bubbles from sounding like a machine. */
const BUBBLE_DRIFT = 1.618
const MAX_ECHO_SECONDS = 1
/**
 * A microphone without the processing of calls gives speech at about -40 dB, and
 * music plays at about -14. Every level above the threshold comes out almost the
 * same, so whoever speaks low or far is heard too.
 */
const LEVELER = { threshold: -42, knee: 6, ratio: 6, attack: 0.004, release: 0.2 }
const LEVELER_BOOST_DB = 24
/** How fast the gate follows the voice. */
const GATE_HZ = 12

export interface VoiceChain {
  input: AudioNode
  output: AudioNode
  /** Ramps to these parameters. */
  apply: (params: VoiceParams) => void
  /** 1 is the level of the music. */
  setVolume: (volume: number) => void
  /** Fades out, stops every source and disconnects. */
  close: () => void
}

type SetParam = (param: AudioParam, value: number) => void

/**
 * One voice, from the microphone to the voiceBus:
 *
 *   input → leveler → pitch shifter → distortion → bubbles ─┬───────────→ volume → output
 *                                                           └→ echo A ⇄ echo B → volume
 *
 * It uses native nodes only: a worklet would be one more file to load under
 * the CSP and to run in its own time slice, for the same delay lines.
 */
export function createVoiceChain(ctx: BaseAudioContext, params: VoiceParams, initialVolume = 1): VoiceChain {
  const input = new GainNode(ctx, { channelCount: 1, channelCountMode: 'explicit' })
  const rumble = new BiquadFilterNode(ctx, { type: 'highpass', frequency: RUMBLE_HZ })
  const level = new GainNode(ctx)
  const volume = new GainNode(ctx, { gain: initialVolume })
  const output = new GainNode(ctx, { gain: 0 })
  level.connect(volume).connect(output)

  // Chromium puts nodes without input to sleep and loses their ramps, as with a muted microphone
  const awake = new ConstantSourceNode(ctx, { offset: 0 })
  awake.connect(input)
  awake.start()

  const leveler = createLeveler(ctx)
  const pitch = createPitchShifter(ctx)
  const distortion = createDistortion(ctx)
  const bubbles = createBubbles(ctx)
  const echo = createEcho(ctx)
  input.connect(rumble).connect(leveler.input)
  leveler.output.connect(pitch.input)
  pitch.output.connect(distortion.input)
  distortion.output.connect(bubbles.input)
  bubbles.output.connect(level)
  bubbles.output.connect(echo.input)
  echo.output.connect(level)

  const set = (setParam: SetParam, next: VoiceParams) => {
    for (const stage of [pitch, distortion, bubbles, echo]) stage.set(setParam, next)
    setParam(level.gain, next.level ?? 1)
  }
  const ramp: SetParam = (param, value) => rampParam(ctx, param, value, RAMP_SECONDS)

  set((param, value) => { param.value = value }, params)
  rampParam(ctx, output.gain, 1, FADE_SECONDS)

  return {
    input,
    output,
    apply: (next) => set(ramp, next),
    setVolume: (next) => ramp(volume.gain, next),
    close: () => {
      rampParam(ctx, output.gain, 0, FADE_SECONDS)
      awake.onended = () => {
        output.disconnect()
        awake.disconnect()
      }
      for (const source of [awake, pitch.source, ...bubbles.sources]) source.stop(ctx.currentTime + RELEASE_SECONDS)
    }
  }
}

/** Continues from wherever the parameter is, even in the middle of another ramp. */
function rampParam(ctx: BaseAudioContext, param: AudioParam, value: number, timeConstant: number): void {
  param.cancelScheduledValues(ctx.currentTime)
  param.setTargetAtTime(value, ctx.currentTime, timeConstant)
}

/** Brings any voice to the same level, and leaves the hiss of the pauses where it was. */
function createLeveler(ctx: BaseAudioContext) {
  const input = new GainNode(ctx)
  const gate = new GainNode(ctx, { gain: 0 })
  input
    .connect(new WaveShaperNode(ctx, { curve: rectifierCurve() }))
    .connect(new BiquadFilterNode(ctx, { type: 'lowpass', frequency: GATE_HZ, Q: -3 }))
    .connect(new WaveShaperNode(ctx, { curve: gateCurve() }))
    .connect(gate.gain)

  const compressor = new DynamicsCompressorNode(ctx, LEVELER)
  // The node already makes everything louder by about this amount, as the Web Audio specification defines
  const ownBoostDb = -0.6 * LEVELER.threshold * (1 - 1 / LEVELER.ratio)
  const boost = new GainNode(ctx, { gain: 10 ** ((LEVELER_BOOST_DB - ownBoostDb) / 20) })
  input.connect(gate).connect(compressor).connect(boost)
  return { input, output: boost }
}

/** Two delay lines that keep sliding and take turns, each silent while it jumps back. */
function createPitchShifter(ctx: BaseAudioContext) {
  const input = new GainNode(ctx)
  const output = new GainNode(ctx)
  const direct = new GainNode(ctx)
  const shifted = new GainNode(ctx)
  input.connect(direct).connect(output)
  shifted.connect(output)

  // One second long, so its speed is the number of sweeps per second
  const tables = grainTables(ctx.sampleRate)
  const buffer = new AudioBuffer({ length: ctx.sampleRate, numberOfChannels: tables.length, sampleRate: ctx.sampleRate })
  tables.forEach((table, channel) => buffer.copyToChannel(table, channel))
  const source = new AudioBufferSourceNode(ctx, { buffer, loop: true })
  const splitter = new ChannelSplitterNode(ctx, { numberOfOutputs: tables.length })
  source.connect(splitter)

  const lines = [0, 1].map((index) => {
    const delay = new DelayNode(ctx, { maxDelayTime: 0.1 })
    const span = new GainNode(ctx)
    const level = new GainNode(ctx, { gain: 0 })
    splitter.connect(span, index)
    span.connect(delay.delayTime)
    splitter.connect(level.gain, index + 2)
    input.connect(delay).connect(level).connect(shifted)
    return { delay, span }
  })
  source.start()

  return {
    input,
    output,
    source,
    set: (setParam: SetParam, { pitchShift }: VoiceParams) => {
      const { rate, start, span } = grainSweep(pitchShift)
      setParam(source.playbackRate, rate)
      // Lines that stand still would only color the voice
      setParam(direct.gain, pitchShift === 0 ? 1 : 0)
      setParam(shifted.gain, pitchShift === 0 ? 0 : 1)
      for (const line of lines) {
        setParam(line.delay.delayTime, start)
        setParam(line.span.gain, span)
      }
    }
  }
}

function createDistortion(ctx: BaseAudioContext) {
  const input = new GainNode(ctx)
  const shaper = new WaveShaperNode(ctx, { curve: distortionCurve() })
  const output = new GainNode(ctx)
  input.connect(shaper).connect(output)
  return {
    input,
    output,
    set: (setParam: SetParam, { distortion }: VoiceParams) => {
      const { drive, makeup } = distortionGains(distortion)
      setParam(input.gain, drive)
      setParam(output.gain, makeup)
    }
  }
}

/** A lowpass, as heard under water, that wobbles together with the volume. */
function createBubbles(ctx: BaseAudioContext) {
  const filter = new BiquadFilterNode(ctx, { type: 'lowpass', Q: 0 })
  const output = new GainNode(ctx)
  const cents = new GainNode(ctx)
  const tremolo = new GainNode(ctx)
  const sources = [new OscillatorNode(ctx), new OscillatorNode(ctx)]
  for (const source of sources) {
    source.connect(cents)
    source.connect(tremolo)
    source.start()
  }
  cents.connect(filter.detune)
  tremolo.connect(output.gain)
  filter.connect(output)
  return {
    input: filter,
    output,
    sources,
    set: (setParam: SetParam, { bubbleRate }: VoiceParams) => {
      const isOn = bubbleRate !== undefined
      setParam(filter.frequency, isOn ? SUBMERGED_HZ : OPEN_HZ)
      setParam(filter.Q, isOn ? 1 : 0)
      // Two oscillators add up here, so each has half of the depth
      setParam(cents.gain, isOn ? BUBBLE_CENTS / 2 : 0)
      setParam(tremolo.gain, isOn ? BUBBLE_DEPTH / 2 : 0)
      setParam(output.gain, isOn ? 1 - BUBBLE_DEPTH : 1)
      if (isOn) sources.forEach((source, i) => setParam(source.frequency, i ? bubbleRate * BUBBLE_DRIFT : bubbleRate))
    }
  }
}

/** Two delays that feed each other. With spread, each echo comes from the opposite side of the last one. */
function createEcho(ctx: BaseAudioContext) {
  const input = new GainNode(ctx)
  const output = new GainNode(ctx)
  const [left, right] = [-1, 1].map((side) => {
    const delay = new DelayNode(ctx, { maxDelayTime: MAX_ECHO_SECONDS })
    const feedback = new GainNode(ctx)
    const pan = new StereoPannerNode(ctx)
    delay.connect(feedback)
    delay.connect(pan).connect(output)
    return { side, delay, feedback, pan }
  })
  input.connect(left.delay)
  left.feedback.connect(right.delay)
  right.feedback.connect(left.delay)
  return {
    input,
    output,
    set: (setParam: SetParam, { reverbAmount, echoDelay, echoSpread = 0 }: VoiceParams) => {
      setParam(output.gain, reverbAmount)
      for (const { side, delay, feedback, pan } of [left, right]) {
        setParam(delay.delayTime, echoDelay)
        setParam(feedback.gain, echoFeedback(reverbAmount))
        setParam(pan.pan, side * echoSpread)
      }
    }
  }
}
