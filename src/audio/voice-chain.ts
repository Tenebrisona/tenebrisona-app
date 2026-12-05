import { recordNoise, rectifierCurve } from './acoustic-dsp'
import {
  distortionCurve, distortionGains, echoFeedback, FORMANTS, gateCurve, grainSweep, grainTables, reverbTail, throatShape
} from './voice-dsp'
import { NATIVE_BUBBLE_DEPTH } from './voice-presets'
import type { ChainParams } from './voice-presets'

const VOLUME_SECONDS = 0.03
/** From one voice to another. */
const GLIDE_SECONDS = 0.1
const FADE_SECONDS = 0.008
/** Five times the fade: what is left is below -40 dB. */
export const RELEASE_SECONDS = 0.04
const RUMBLE_HZ = 80
const OPEN_HZ = 18_000
/** Lower than this, the consonants go and nobody understands the words. */
const SUBMERGED_HZ = 1300
/** How far each bubble moves the filter, in cents, and the volume, in a native voice. */
const BUBBLE_CENTS = 1200
const BUBBLE_DEPTH = 0.4
/** A second, unrelated speed keeps the bubbles from sounding like a machine. */
const BUBBLE_DRIFT = 1.618
const MAX_ECHO_SECONDS = 1
/** A delay that slides changes the pitch of what is in it. Past this, the echo goes silent and jumps. */
const MAX_ECHO_SLIDE_SECONDS = 0.03
const ECHO_JUMP = { fadeOut: 0.02, silence: 0.01, fadeIn: 0.05 }
const FORMANT_Q = 1.4
const TILT_HZ = 1000
/** What a horn or a radio of 1920 lets through. Each edge falls by 24 dB per octave, flat inside (Butterworth). */
const RADIO = { lowHz: 300, highHz: 3000, edgeQ: [-5.33, 2.32] }
/** How fast the noise of the record follows the voice. */
const RECORD_FOLLOW_HZ = 8
const EQ = { lowHz: 200, midHz: 1000, midQ: 0.7, highHz: 3500 }
/** With all of the reverb, the voice itself is this much lower, as if it were far. */
const REVERB_DISTANCE = 0.6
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
  /** The finished voice, before its volume. */
  tap: AudioNode
  /** Ramps to these parameters. */
  apply: (params: ChainParams) => void
  /** 1 is the level of the music. */
  setVolume: (volume: number) => void
  /** Fades out, stops every source and disconnects. */
  close: () => void
}

/**
 * 'ratio' is for what is heard in ratios. A gain that makes up for another one, or
 * for a filter in dB, must move in step with it: in a straight line, the one that
 * rises gets there before the other falls, and the change bursts.
 */
type SetParam = (param: AudioParam, value: number, shape?: 'linear' | 'ratio') => void

/**
 * One voice, from the microphone to the voiceBus:
 *
 *   input → leveler → pitch shifter → throat → distortion → bubbles → EQ → radio ─┬─────────────→ level → volume → output
 *                                                                                 ├→ echo A ⇄ echo B → level
 *                                                                                 └→ reverb → level
 *
 * It uses native nodes only: a worklet would be one more file to load under
 * the CSP and to run in its own time slice, for the same delay lines.
 */
export function createVoiceChain(ctx: BaseAudioContext, params: ChainParams, initialVolume = 1): VoiceChain {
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
  const throat = createThroat(ctx)
  const distortion = createDistortion(ctx)
  const bubbles = createBubbles(ctx)
  const eq = createEq(ctx)
  const radio = createRadio(ctx)
  const echo = createEcho(ctx)
  const reverb = createReverb(ctx)
  input.connect(rumble).connect(leveler.input)
  leveler.output.connect(pitch.input)
  pitch.output.connect(throat.input)
  throat.output.connect(distortion.input)
  distortion.output.connect(bubbles.input)
  bubbles.output.connect(eq.input)
  eq.output.connect(radio.input)
  radio.output.connect(reverb.input)
  radio.output.connect(echo.input)
  echo.output.connect(level)
  reverb.output.connect(level)

  const set = (setParam: SetParam, next: ChainParams) => {
    for (const stage of [pitch, throat, distortion, bubbles, eq, radio, echo, reverb]) stage.set(setParam, next)
    setParam(level.gain, next.level ?? 1, 'ratio')
  }
  const glide: SetParam = (param, value, shape) => glideParam(ctx, param, value, shape)

  set((param, value) => { param.value = value }, params)
  rampParam(ctx, output.gain, 1, FADE_SECONDS)

  return {
    input,
    output,
    tap: level,
    apply: (next) => set(glide, next),
    setVolume: (next) => rampParam(ctx, volume.gain, next, VOLUME_SECONDS),
    close: () => {
      rampParam(ctx, output.gain, 0, FADE_SECONDS)
      awake.onended = () => {
        output.disconnect()
        // A meter keeps pulling whatever is connected to it
        level.disconnect()
        awake.disconnect()
      }
      for (const source of [awake, pitch.source, ...bubbles.sources, ...radio.sources]) source.stop(ctx.currentTime + RELEASE_SECONDS)
    }
  }
}

/** Continues from wherever the parameter is, even in the middle of another ramp. */
function rampParam(ctx: BaseAudioContext, param: AudioParam, value: number, timeConstant: number): void {
  param.cancelScheduledValues(ctx.currentTime)
  param.setTargetAtTime(value, ctx.currentTime, timeConstant)
}

/** All of them take the same time, so what cancels out at both ends also does on the way. */
function glideParam(ctx: BaseAudioContext, param: AudioParam, value: number, shape: 'linear' | 'ratio' = 'linear'): void {
  const from = holdParam(ctx, param)
  const end = ctx.currentTime + GLIDE_SECONDS
  if (shape === 'ratio' && from * value > 0) param.exponentialRampToValueAtTime(value, end)
  else param.linearRampToValueAtTime(value, end)
}

/** Drops what was scheduled and starts from where the parameter is. */
function holdParam(ctx: BaseAudioContext, param: AudioParam): number {
  const { value } = param
  param.cancelScheduledValues(ctx.currentTime)
  param.setValueAtTime(value, ctx.currentTime)
  return value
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
    set: (setParam: SetParam, { pitchShift }: ChainParams) => {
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

/** Cuts the resonances of the voice where they are and raises them where they go. */
function createThroat(ctx: BaseAudioContext) {
  const tilt = new BiquadFilterNode(ctx, { type: 'highshelf', frequency: TILT_HZ })
  const pairs = FORMANTS.map((frequency) => ({
    frequency,
    from: new BiquadFilterNode(ctx, { type: 'peaking', frequency, Q: FORMANT_Q }),
    to: new BiquadFilterNode(ctx, { type: 'peaking', frequency, Q: FORMANT_Q })
  }))
  const output = chainOf([tilt, ...pairs.flatMap(({ from, to }) => [from, to])])
  return {
    input: tilt,
    output,
    set: (setParam: SetParam, { formantShift = 0 }: ChainParams) => {
      const { resonanceDb, ratio, tiltDb } = throatShape(formantShift)
      setParam(tilt.gain, tiltDb)
      for (const { frequency, from, to } of pairs) {
        setParam(from.gain, -resonanceDb)
        setParam(to.gain, resonanceDb)
        setParam(to.frequency, frequency * ratio, 'ratio')
      }
    }
  }
}

/** Connects them in a row and gives the last one. */
const chainOf = (nodes: AudioNode[]): AudioNode => nodes.reduce((from, to) => from.connect(to))

function createEq(ctx: BaseAudioContext) {
  const low = new BiquadFilterNode(ctx, { type: 'lowshelf', frequency: EQ.lowHz })
  const mid = new BiquadFilterNode(ctx, { type: 'peaking', frequency: EQ.midHz, Q: EQ.midQ })
  const high = new BiquadFilterNode(ctx, { type: 'highshelf', frequency: EQ.highHz })
  return {
    input: low,
    output: chainOf([low, mid, high]),
    set: (setParam: SetParam, { eqLowDb = 0, eqMidDb = 0, eqHighDb = 0 }: ChainParams) => {
      setParam(low.gain, eqLowDb)
      setParam(mid.gain, eqMidDb)
      setParam(high.gain, eqHighDb)
    }
  }
}

/** A narrow band, with the noise of an old record that is only there while the voice is. */
function createRadio(ctx: BaseAudioContext) {
  const input = new GainNode(ctx)
  const output = new GainNode(ctx)
  const direct = new GainNode(ctx)
  const wet = new GainNode(ctx, { gain: 0 })
  input.connect(direct).connect(output)
  const sources: AudioScheduledSourceNode[] = []
  /** As the room of the reverb, it comes with the first voice that uses it. */
  const addBand = () => {
    const band = (['highpass', 'lowpass'] as const).flatMap((type) =>
      RADIO.edgeQ.map((Q) => new BiquadFilterNode(ctx, { type, frequency: type === 'highpass' ? RADIO.lowHz : RADIO.highHz, Q })))
    input.connect(band[0])
    chainOf(band).connect(wet).connect(output)

    const samples = recordNoise(ctx.sampleRate)
    const buffer = new AudioBuffer({ length: samples.length, sampleRate: ctx.sampleRate })
    buffer.copyToChannel(samples, 0)
    const record = new AudioBufferSourceNode(ctx, { buffer, loop: true })
    const follower = new GainNode(ctx, { gain: 0 })
    input
      .connect(new WaveShaperNode(ctx, { curve: rectifierCurve() }))
      .connect(new BiquadFilterNode(ctx, { type: 'lowpass', frequency: RECORD_FOLLOW_HZ, Q: -6 }))
      .connect(follower.gain)
    record.connect(follower).connect(band[0])
    record.start()
    sources.push(record)
  }
  return {
    input,
    output,
    sources,
    set: (setParam: SetParam, { radio = 0 }: ChainParams) => {
      if (radio > 0 && sources.length === 0) addBand()
      setParam(direct.gain, 1 - radio)
      setParam(wet.gain, radio)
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
    set: (setParam: SetParam, { distortion }: ChainParams) => {
      const { drive, makeup } = distortionGains(distortion)
      setParam(input.gain, drive, 'ratio')
      setParam(output.gain, makeup, 'ratio')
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
    set: (setParam: SetParam, { bubbleRate, bubbleDepth = NATIVE_BUBBLE_DEPTH }: ChainParams) => {
      const depth = bubbleRate === undefined ? 0 : bubbleDepth / NATIVE_BUBBLE_DEPTH
      // A shallow bubble is also less far under the water
      const submerged = Math.min(1, depth)
      setParam(filter.frequency, OPEN_HZ * (SUBMERGED_HZ / OPEN_HZ) ** submerged, 'ratio')
      setParam(filter.Q, submerged)
      // Two oscillators add up here, so each has half of the depth
      setParam(cents.gain, (depth * BUBBLE_CENTS) / 2)
      setParam(tremolo.gain, (depth * BUBBLE_DEPTH) / 2)
      setParam(output.gain, 1 - depth * BUBBLE_DEPTH)
      if (bubbleRate !== undefined) sources.forEach((source, i) => setParam(source.frequency, i ? bubbleRate * BUBBLE_DRIFT : bubbleRate))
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

  /** The feedback is silent too, or the jump itself would echo. */
  const jump = (seconds: number, volume: number, feedback: number) => {
    const silent = ctx.currentTime + ECHO_JUMP.fadeOut
    const back = silent + ECHO_JUMP.silence
    for (const [param, value] of [[output.gain, volume], [left.feedback.gain, feedback], [right.feedback.gain, feedback]] as const) {
      holdParam(ctx, param)
      param.linearRampToValueAtTime(0, silent)
      param.setValueAtTime(0, back)
      param.linearRampToValueAtTime(value, back + ECHO_JUMP.fadeIn)
    }
    for (const { delay } of [left, right]) {
      holdParam(ctx, delay.delayTime)
      delay.delayTime.setValueAtTime(seconds, silent)
    }
  }
  let isNew = true
  return {
    input,
    output,
    set: (setParam: SetParam, { reverbAmount, echoDelay, echoSpread = 0, echoFeedback: feedbackLevel = echoFeedback(reverbAmount) }: ChainParams) => {
      for (const { side, pan } of [left, right]) setParam(pan.pan, side * echoSpread)
      // Without echoes, their time stays where it is while they fade
      const seconds = reverbAmount > 0 || isNew ? echoDelay : left.delay.delayTime.value
      if (!isNew && Math.abs(seconds - left.delay.delayTime.value) > MAX_ECHO_SLIDE_SECONDS) {
        jump(seconds, reverbAmount, feedbackLevel)
        return
      }
      isNew = false
      setParam(output.gain, reverbAmount)
      for (const { delay, feedback } of [left, right]) {
        setParam(delay.delayTime, seconds)
        setParam(feedback.gain, feedbackLevel)
      }
    }
  }
}

const reverbBuffers = new Map<number, AudioBuffer>()

/** The same for every chain: it takes 0.7 MB, and a new one for each microphone would pile up. */
function reverbBuffer(sampleRate: number): AudioBuffer {
  let buffer = reverbBuffers.get(sampleRate)
  if (!buffer) {
    const tail = reverbTail(sampleRate)
    buffer = new AudioBuffer({ length: tail[0].length, numberOfChannels: tail.length, sampleRate })
    tail.forEach((samples, channel) => buffer!.copyToChannel(samples, channel))
    reverbBuffers.set(sampleRate, buffer)
  }
  return buffer
}

/** The voice itself also goes through here, because it is lower in a large room. */
function createReverb(ctx: BaseAudioContext) {
  const input = new GainNode(ctx)
  const output = new GainNode(ctx)
  const direct = new GainNode(ctx)
  const wet = new GainNode(ctx, { gain: 0 })
  input.connect(direct).connect(output)
  /** The room costs almost as much as the rest of the chain, even in silence: it comes with the first voice that uses it. */
  let hasRoom = false
  const addRoom = () => {
    hasRoom = true
    input.connect(wet).connect(new ConvolverNode(ctx, { buffer: reverbBuffer(ctx.sampleRate) })).connect(output)
  }
  return {
    input,
    output,
    set: (setParam: SetParam, { reverbMix = 0 }: ChainParams) => {
      if (reverbMix > 0 && !hasRoom) addRoom()
      setParam(direct.gain, 1 - REVERB_DISTANCE * reverbMix, 'ratio')
      setParam(wet.gain, reverbMix)
    }
  }
}
