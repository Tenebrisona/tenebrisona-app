/**
 * A stone room and an old machine, for the app and for the phone of a player. The page of the phone receives the
 * source of this function, so it uses nothing from outside itself but the browser, and a comment in it is read by
 * a player. The numbers are always the same, so a sound never changes by itself.
 */

/** Part of the way of a sound, with one control from 0 to 1. */
export interface Stage {
  input: AudioNode
  output: AudioNode
  set: (amount: number, change: (param: AudioParam, value: number) => void) => void
  /** What is still in the air after the sound, from 0 to 1. */
  echo?: AudioParam
  close: () => void
}

export function createAcoustics() {
  /** From the sound to the last of the echo, 60 dB lower. */
  const ROOM_SECONDS = 1.8
  /** What the first wall takes to answer. */
  const ROOM_DELAY_SECONDS = 0.022
  /** The first walls, in seconds and from 0 to 1, for each side. */
  const WALLS = [
    [[0.022, 0.8], [0.037, 0.5], [0.058, 0.35]],
    [[0.026, 0.75], [0.041, 0.55], [0.067, 0.3]]
  ] as const

  /** The answer of a crypt of wet stone, one channel for each side: a few walls, and then a dark tail. */
  function stoneRoom(sampleRate: number): Float32Array<ArrayBuffer>[] {
    const length = Math.round(ROOM_SECONDS * sampleRate)
    const start = Math.round(ROOM_DELAY_SECONDS * sampleRate)
    return WALLS.map((walls, side) => {
      const answer = new Float32Array(length)
      let seed = (side + 1) * 1925
      let [smooth, smoother] = [0, 0]
      for (let i = start; i < length; i++) {
        seed = (seed * 48_271) % 2_147_483_647
        const progress = (i - start) / (length - start)
        // Water and stone keep less of the highs at each turn. The pole is of 48 kHz: another rate moves it little
        const open = 0.3 * 0.12 ** progress
        smooth += ((seed / 2_147_483_647) * 2 - 1 - smooth) * open
        smoother += (smooth - smoother) * open
        // The echo grows before it falls: far walls answer later than near ones
        const rise = Math.min(1, (i - start) / (0.05 * sampleRate))
        answer[i] = (smoother / open) * rise * 0.1 * 10 ** (-3 * progress)
      }
      for (const [seconds, level] of walls) {
        const at = Math.round(seconds * sampleRate)
        // Not a click: a wall also takes the highs
        for (let i = 0; i < 24; i++) answer[at + i] += (level / 12) * Math.sin((Math.PI * (i + 0.5)) / 24) ** 2
      }
      return answer
    })
  }

  const CURVE_SAMPLES = 2049
  const VALVE_DRIVE = 1.8
  /** Where the valve rests: off the center, so that one side of the wave bends before the other. */
  const VALVE_BIAS = 0.25

  /** A valve that is a little too hot. A low level passes as it is, and silence stays silence. */
  function valveCurve(): Float32Array<ArrayBuffer> {
    const rest = Math.tanh(VALVE_BIAS)
    const slope = VALVE_DRIVE * (1 - rest ** 2)
    const curve = Float32Array.from({ length: CURVE_SAMPLES }, (_, i) =>
      (Math.tanh((VALVE_DRIVE * (2 * i - (CURVE_SAMPLES - 1))) / (CURVE_SAMPLES - 1) + VALVE_BIAS) - rest) / slope)
    curve[(CURVE_SAMPLES - 1) / 2] = 0
    return curve
  }

  /** How the turntable misses its speed: slowly at each turn of a 78, and fast by its gears. `depth` is a part of the speed. */
  const TURNTABLE = [{ hz: 1.3, depth: 0.0035 }, { hz: 7.1, depth: 0.0012 }] as const

  /** The swing of a delay that changes the speed by `depth`, in seconds. */
  const swingOf = ({ hz, depth }: { hz: number; depth: number }): number => depth / (2 * Math.PI * hz)
  /** In the middle of the swing. */
  const TURNTABLE_DELAY_SECONDS = 0.002

  /** Full-wave rectifier. */
  const rectifierCurve = (): Float32Array<ArrayBuffer> => Float32Array.of(1, 0, 1)

  /** Three turns of a record at 78 rpm. */
  const RECORD_SECONDS = (3 * 60) / 78
  const CRACKLES_PER_SECOND = 9
  const CRACKLE_SECONDS = 0.0012

  /** The surface of an old record, for a voice at 1: a hiss 26 dB under it, and crackles of every size up to 0.6. */
  function recordNoise(sampleRate: number): Float32Array<ArrayBuffer> {
    // Always the same record: the loudness measured for a voice stays true
    let seed = 1920
    const random = () => {
      seed = (seed * 48_271) % 2_147_483_647
      return seed / 2_147_483_647
    }
    const noise = Float32Array.from({ length: Math.round(RECORD_SECONDS * sampleRate) }, () => (random() * 2 - 1) * 0.087)
    const fall = CRACKLE_SECONDS * sampleRate
    for (let n = 0; n < RECORD_SECONDS * CRACKLES_PER_SECOND; n++) {
      const start = Math.floor(random() * (noise.length - 5 * fall))
      // Most of them are small
      const size = (0.1 + 0.5 * random() ** 3) * (random() < 0.5 ? -1 : 1)
      for (let i = 0; i < 5 * fall; i++) noise[start + i] += size * (random() * 2 - 1) * Math.exp(-i / fall)
    }
    return noise
  }

  /** With all of the room, the sound itself is this much lower, as if it were far. */
  const ROOM_DISTANCE = 0.6
  /** How fast the noise of the record follows the sound. */
  const RECORD_FOLLOW_HZ = 8
  /** Under everything that is heard. A valve moves the center of the wave. */
  const RUMBLE_HZ = 30

  /** Made once for each rate, and only when a sound uses it. */
  function keep(make: (sampleRate: number) => Float32Array<ArrayBuffer>[]): (ctx: BaseAudioContext) => AudioBuffer {
    const buffers = new Map<number, AudioBuffer>()
    return ({ sampleRate }) => {
      let buffer = buffers.get(sampleRate)
      if (!buffer) {
        const channels = make(sampleRate)
        buffer = new AudioBuffer({ length: channels[0].length, numberOfChannels: channels.length, sampleRate })
        channels.forEach((samples, channel) => buffer!.copyToChannel(samples, channel))
        buffers.set(sampleRate, buffer)
      }
      return buffer
    }
  }
  const roomBuffer = keep(stoneRoom)
  const recordBuffer = keep((sampleRate) => [recordNoise(sampleRate)])

  /** The sound, lower, and the answer of the stone. */
  function createRoom(ctx: BaseAudioContext): Stage {
    const input = new GainNode(ctx)
    const output = new GainNode(ctx)
    const direct = new GainNode(ctx)
    const wet = new GainNode(ctx)
    const echo = new GainNode(ctx)
    const stone = new ConvolverNode(ctx, { buffer: roomBuffer(ctx) })
    input.connect(direct).connect(output)
    input.connect(wet).connect(stone).connect(echo).connect(output)
    return {
      input,
      output,
      echo: echo.gain,
      set: (amount, change) => {
        change(direct.gain, 1 - ROOM_DISTANCE * amount)
        change(wet.gain, amount)
      },
      close: () => [input, direct, wet, stone, echo, output].forEach((node) => node.disconnect())
    }
  }

  /** The turntable, the valve, and the surface of the record, which is silent when the sound is. */
  function createMachine(ctx: BaseAudioContext): Stage {
    const input = new DelayNode(ctx, { maxDelayTime: 4 * TURNTABLE_DELAY_SECONDS, delayTime: TURNTABLE_DELAY_SECONDS })
    const wobble = TURNTABLE.map(({ hz }) => ({ source: new OscillatorNode(ctx, { frequency: hz }), swing: new GainNode(ctx) }))
    for (const { source, swing } of wobble) source.connect(swing).connect(input.delayTime)

    const clean = new GainNode(ctx)
    const hot = new GainNode(ctx)
    const valve = new WaveShaperNode(ctx, { curve: valveCurve() })
    const output = new BiquadFilterNode(ctx, { type: 'highpass', frequency: RUMBLE_HZ, Q: -3 })
    input.connect(clean).connect(output)
    input.connect(valve).connect(hot).connect(output)

    const record = new AudioBufferSourceNode(ctx, { buffer: recordBuffer(ctx), loop: true })
    const rectifier = new WaveShaperNode(ctx, { curve: rectifierCurve() })
    const smoother = new BiquadFilterNode(ctx, { type: 'lowpass', frequency: RECORD_FOLLOW_HZ, Q: -6 })
    const follower = new GainNode(ctx, { gain: 0 })
    const noise = new GainNode(ctx)
    input.connect(rectifier).connect(smoother).connect(follower.gain)
    record.connect(follower).connect(noise).connect(output)

    const sources = [record, ...wobble.map(({ source }) => source)]
    for (const source of sources) source.start()
    return {
      input,
      output,
      set: (amount, change) => {
        change(clean.gain, 1 - amount)
        change(hot.gain, amount)
        change(noise.gain, amount)
        wobble.forEach(({ swing }, i) => change(swing.gain, amount * swingOf(TURNTABLE[i])))
      },
      close: () => {
        for (const source of sources) source.stop()
        for (const node of [input, clean, hot, valve, output, rectifier, smoother, follower, noise, ...sources, ...wobble.map(({ swing }) => swing)]) node.disconnect()
      }
    }
  }

  return {
    ROOM_SECONDS, ROOM_DELAY_SECONDS, ROOM_DISTANCE, TURNTABLE, TURNTABLE_DELAY_SECONDS,
    stoneRoom, valveCurve, swingOf, rectifierCurve, recordNoise, createRoom, createMachine
  }
}
