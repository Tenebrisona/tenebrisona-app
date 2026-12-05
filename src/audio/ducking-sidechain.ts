import { rectifierCurve } from './acoustic-dsp'
import { DUCKING_REDUCTION_DB } from '../shared/types/settings.types'

/** Inside the graph, a level is a signal: 0 is this floor or less, and 0.01 is one dB. */
const FLOOR_DB = -70
const DB = 0.01
/** The average of a rectified voice or hiss is about this much under its RMS, which the settings and the meter use. */
const AVERAGE_TO_RMS_DB = 1.5
/** The noise gate: the hiss of a microphone never counts as speech, whatever the threshold. */
const GATE_DB = -56
/** Once the music is down, a voice that falls a little keeps it there. */
const HYSTERESIS_DB = 4

const LEVEL_HIGHPASS_HZ = 120
const LEVEL_HZ = 12
/** Critically damped, it goes down in about 50 ms and has no corner that could click. */
const ATTACK_HZ = 12
const CRITICALLY_DAMPED_DB = -6.02
/** Longer than the pauses between syllables and most words. */
const HOLD_SECONDS = 0.25
const RELEASE_SECONDS = 0.75

/** Of the delay in each feedback loop. */
const LOOP_SECONDS = 0.005
/** Chromium takes one render block more to close a loop. The end-to-end test measures the times that come from this. */
const BLOCK_SAMPLES = 128
/** Slower than most instruments die out, to cover the delay of the speakers and the echo of the room. */
const MUSIC_FALL_DB = 40
/** In a sound that has just begun, the microphone has not heard it yet: the leak is learned as if it came up at this speed. */
const LEARN_RISE_DB = 30

/** From the sound that the app plays to the same sound in the microphone. Under the minimum, it never reaches the threshold. */
const LEAK_DB = { min: -50, max: -20 }
/**
 * The leak goes up slowly and down fast, so it settles on the quietest moments,
 * when nobody speaks and only the speakers are heard.
 */
const LEAK_RISE_DB = 2
const LEAK_FALL_DB = 30
/** How far above the leak a voice must be. Music in a room does not keep a fixed distance from its source. */
const LEAK_MARGIN_DB = 12
/** Under this the app plays nothing that tells about the leak. */
const AUDIBLE_DB = -50
/** A microphone that has just opened gives some silence first, and then its leak is learned fast. */
const LEARN_FROM_SECONDS = 0.1
const LEARN_UNTIL_SECONDS = 0.4
const LEARN_SPEED = 6

const SET_SECONDS = 0.03

export interface DuckingSettings {
  enabled: boolean
  thresholdDb: number
  reductionDb: number
}

export interface DuckingSidechain {
  microphone: AudioNode
  /** What the ducking lowers, taken before it. */
  music: AudioNode
  /** Everything else that comes out of the speakers, except the voice of the Keeper. Part of it may be lowered too. */
  others: AudioNode
  /** For the AudioParam of a gain worth 1: from 0, untouched, down to the reduction. */
  output: AudioNode
  /** The microphone has just opened. */
  open: () => void
  close: () => void
  set: (settings: DuckingSettings) => void
}

const toSignal = (db: number): number => (db - FLOOR_DB) * DB

/** From an average level to a signal in dB. Silence gives exactly 0, as a node that sleeps does. */
function levelCurve(): Float32Array<ArrayBuffer> {
  const center = 8192
  return Float32Array.from({ length: center * 2 + 1 }, (_, i) =>
    i <= center ? 0 : Math.max(0, toSignal(20 * Math.log10((i - center) / center) + AVERAGE_TO_RMS_DB)))
}

/** From 0 to 1, the largest reduction, to what is added to a gain of 1. */
function gainCurve(): Float32Array<ArrayBuffer> {
  const center = 512
  return Float32Array.from({ length: center * 2 + 1 }, (_, i) =>
    10 ** ((-DUCKING_REDUCTION_DB.max * Math.max(0, i - center)) / center / 20) - 1)
}

/** One step of the leak, from how wrong it is. It saturates at 1 dB. */
const leakStepCurve = (period: number): Float32Array<ArrayBuffer> =>
  Float32Array.from({ length: 201 }, (_, i) =>
    i === 100 ? 0 : (i > 100 ? LEAK_RISE_DB : -LEAK_FALL_DB) * DB * period)

const leakRangeCurve = (): Float32Array<ArrayBuffer> =>
  Float32Array.from({ length: 2001 }, (_, i) => Math.min(LEAK_DB.max * DB, Math.max(LEAK_DB.min * DB, i / 1000 - 1)))

/**
 * Decides, on the audio clock, how much the music goes down while the Keeper
 * speaks. Timers and frames stop with the window minimized; these nodes do not.
 *
 *   microphone → level ─→ over the threshold? ─┐
 *                   └──→ over the leak? ───────┴→ hold and release → attack → output
 *   music, others → level → leak
 *
 * With speakers, the music comes back through the microphone. A threshold alone
 * would take it for a voice, lower it, stop hearing it, and start over forever.
 * So the voice must also be louder than what the app itself puts in there.
 */
export function createDuckingSidechain(ctx: BaseAudioContext): DuckingSidechain {
  /** Of one turn of a loop. */
  const period = LOOP_SECONDS + BLOCK_SAMPLES / ctx.sampleRate
  const constant = (offset: number) => {
    const source = new ConstantSourceNode(ctx, { offset })
    source.start()
    return source
  }
  const sum = (...inputs: AudioNode[]) => {
    const node = new GainNode(ctx)
    for (const input of inputs) input.connect(node)
    return node
  }
  const scale = (input: AudioNode, gain: number) => input.connect(new GainNode(ctx, { gain }))
  const shape = (input: AudioNode, curve: Float32Array<ArrayBuffer>) => input.connect(new WaveShaperNode(ctx, { curve }))
  const filter = (input: AudioNode, options: BiquadFilterOptions) => input.connect(new BiquadFilterNode(ctx, options))
  const delay = () => new DelayNode(ctx, { delayTime: LOOP_SECONDS, maxDelayTime: LOOP_SECONDS * 2 })
  /** Nothing below 0, and 1 at most: a WaveShaper clamps its input. */
  const clamp = (input: AudioNode) => shape(input, Float32Array.of(0, 0, 1))
  /** 1 above zero, with 1 dB in between. */
  const isPositive = (input: AudioNode) => clamp(scale(input, 1 / DB))
  const max = (a: AudioNode, b: AudioNode) => sum(b, clamp(sum(a, scale(b, -1))))

  const monoInput = () => new GainNode(ctx, { channelCount: 1, channelCountMode: 'explicit' })
  const levels = levelCurve()
  const levelOf = (input: AudioNode) => {
    const voiced = filter(input, { type: 'highpass', frequency: LEVEL_HIGHPASS_HZ })
    return shape(filter(shape(voiced, rectifierCurve()), { type: 'lowpass', frequency: LEVEL_HZ, Q: -3 }), levels)
  }
  /** Goes up with the input, and down no faster than this. `before` is the output one loop ago. */
  const follow = (input: AudioNode, fallPerSecond: number) => {
    const before = delay()
    const now = max(input, sum(before, constant(-fallPerSecond * period)))
    // Without the clamp, silence would take it below zero
    const output = clamp(now)
    output.connect(before)
    return { output, before }
  }

  /** Goes down with the input, and up no faster than this. */
  const lag = (input: AudioNode, risePerSecond: number) => {
    const before = delay()
    const excess = clamp(sum(input, scale(before, -1), constant(-risePerSecond * period)))
    const output = sum(input, scale(excess, -1))
    output.connect(before)
    return output
  }

  const microphone = monoInput()
  const music = monoInput()
  const others = monoInput()

  // The reduction in use, which the leak of the music follows
  const reduction = new GainNode(ctx, { gain: 0 })
  const reductionBefore = delay()
  reduction.connect(reductionBefore)

  const voiceLevel = levelOf(microphone)
  const minusReduction = scale(reductionBefore, -DUCKING_REDUCTION_DB.max * DB)
  const musicNow = levelOf(music)
  const musicLevel = sum(follow(musicNow, MUSIC_FALL_DB * DB).output, minusReduction)
  // What the ducking lowers in here must not look like a sound that dies out: the leak would be
  // learned wrong, and the way back up taken for a voice. So the reduction is added before and taken after.
  const othersNow = levelOf(others)
  const othersLevel = sum(follow(sum(othersNow, scale(minusReduction, -1)), MUSIC_FALL_DB * DB).output, minusReduction)
  const played = max(othersLevel, musicLevel)
  const distance = sum(voiceLevel, scale(played, -1))
  // The leak is learned from what plays right now. In the gap between two beats, `played` still holds
  // the last one: the leak would look small, and the next beat would pass for a voice.
  const heardNow = lag(max(othersNow, sum(musicNow, minusReduction)), LEARN_RISE_DB * DB)

  const leakBefore = delay()
  const minusLeak = scale(leakBefore, -1)
  const speed = new GainNode(ctx)
  const isAudible = new GainNode(ctx, { gain: 0 })
  isPositive(sum(heardNow, constant(-toSignal(AUDIBLE_DB)))).connect(isAudible.gain)
  shape(sum(voiceLevel, scale(heardNow, -1), minusLeak), leakStepCurve(period)).connect(speed).connect(isAudible)
  // While the microphone is closed, this keeps the leak at its maximum
  const reset = constant(1)
  shape(sum(leakBefore, isAudible, reset), leakRangeCurve()).connect(leakBefore)

  const minusThreshold = constant(-1)
  const hysteresis = new GainNode(ctx, { gain: 0 })
  const isLoud = isPositive(sum(voiceLevel, minusThreshold, hysteresis))
  const isOverLeak = isPositive(sum(distance, minusLeak, constant(-LEAK_MARGIN_DB * DB)))
  const isSpeech = clamp(sum(isLoud, isOverLeak, constant(-1)))

  // Counts down from 1 after the last speech: first the hold, then the way up
  const total = HOLD_SECONDS + RELEASE_SECONDS
  const countdown = follow(isSpeech, 1 / total)
  const depth = (input: AudioNode) => clamp(scale(input, total / RELEASE_SECONDS))
  depth(countdown.before).connect(hysteresis)
  filter(depth(countdown.output), { type: 'lowpass', frequency: ATTACK_HZ, Q: CRITICALLY_DAMPED_DB }).connect(reduction)

  const ramp = (param: AudioParam, value: number) => {
    param.cancelScheduledValues(ctx.currentTime)
    param.setTargetAtTime(value, ctx.currentTime, SET_SECONDS)
  }

  return {
    microphone,
    music,
    others,
    output: shape(reduction, gainCurve()),
    open: () => {
      const now = ctx.currentTime
      for (const param of [reset.offset, speed.gain]) param.cancelScheduledValues(now)
      reset.offset.setValueAtTime(0, now + LEARN_FROM_SECONDS)
      speed.gain.setValueAtTime(LEARN_SPEED, now)
      speed.gain.setValueAtTime(1, now + LEARN_UNTIL_SECONDS)
    },
    close: () => {
      reset.offset.cancelScheduledValues(ctx.currentTime)
      reset.offset.setValueAtTime(1, ctx.currentTime)
    },
    set: ({ enabled, thresholdDb, reductionDb }) => {
      const threshold = Math.max(GATE_DB, thresholdDb)
      ramp(minusThreshold.offset, -toSignal(threshold))
      ramp(hysteresis.gain, Math.min(HYSTERESIS_DB, threshold - GATE_DB) * DB)
      ramp(reduction.gain, enabled ? reductionDb / DUCKING_REDUCTION_DB.max : 0)
    }
  }
}
