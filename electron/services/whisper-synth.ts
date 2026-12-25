/**
 * The sounds that the phone makes by itself. The page receives the source of this function, so
 * it uses nothing from outside itself, and has no comment nor name that tells a player what is what:
 * a1 steps that come closer, a2 whispers in both ears, a3 breath on the nape, a4 a heart that speeds up,
 * a5 hum of the abyss; b1 amnesia (everything goes away), b2 psychosomatic (ringing), b3 violence (a furious heart),
 * b4 paranoia (steps that stop behind), b5 significant person (sobs), b6 faint (the fall), b7 flee (panting and running),
 * b8 hysteria (laughter all around), b9 phobia (a sting and something that crawls), b10 mania (an obsessive tick); c1 test.
 */
export interface SynthVoice {
  /** In seconds, from the moment it was asked for. */
  duration: number
  stop: (at: number) => void
}
export type Synth = (code: string, destination: AudioNode, at: number, seconds?: number) => SynthVoice | null

export function createSynth(context: BaseAudioContext): Synth {
  const noise = context.createBuffer(1, context.sampleRate * 2, context.sampleRate)
  const samples = noise.getChannelData(0)
  for (let i = 0; i < samples.length; i++) samples[i] = Math.random() * 2 - 1
  const between = (min: number, max: number) => min + Math.random() * (max - min)
  const pick = (values: number[]) => values[Math.floor(Math.random() * values.length)]

  return (code, destination, at, seconds) => {
    const sources: AudioScheduledSourceNode[] = []

    interface Shape {
      at: number
      length: number
      level: number
      pan?: number
      panTo?: number
      attack?: number
      release?: number
      filter?: BiquadFilterType
      cutoff?: number
      cutoffTo?: number
      q?: number
    }
    const place = (source: AudioScheduledSourceNode, shape: Shape) => {
      const { length, level, pan = 0, panTo = pan, attack = 0.005, release = length / 2, filter, cutoff = 1000, cutoffTo = cutoff, q = 1 } = shape
      const start = shape.at
      const end = start + length
      const gain = context.createGain()
      gain.gain.setValueAtTime(0, start)
      gain.gain.linearRampToValueAtTime(level, start + Math.min(attack, length / 2))
      gain.gain.setValueAtTime(level, Math.max(start + Math.min(attack, length / 2), end - release))
      gain.gain.linearRampToValueAtTime(0, end)
      const panner = context.createStereoPanner()
      panner.pan.setValueAtTime(pan, start)
      panner.pan.linearRampToValueAtTime(panTo, end)
      if (filter) {
        const biquad = context.createBiquadFilter()
        biquad.type = filter
        biquad.Q.value = q
        biquad.frequency.setValueAtTime(cutoff, start)
        biquad.frequency.exponentialRampToValueAtTime(cutoffTo, end)
        source.connect(biquad).connect(gain)
      } else source.connect(gain)
      gain.connect(panner).connect(destination)
      sources.push(source)
      return { gain, start, end }
    }
    const tone = (type: OscillatorType, from: number, to: number, shape: Shape) => {
      const oscillator = context.createOscillator()
      oscillator.type = type
      oscillator.frequency.setValueAtTime(from, shape.at)
      oscillator.frequency.exponentialRampToValueAtTime(to, shape.at + shape.length)
      const { gain, start, end } = place(oscillator, shape)
      oscillator.start(start)
      oscillator.stop(end + 0.01)
      return gain
    }
    const hiss = (shape: Shape) => {
      const source = context.createBufferSource()
      source.buffer = noise
      source.loop = true
      const { gain, start, end } = place(source, shape)
      source.start(start, between(0, 1.9))
      source.stop(end + 0.01)
      return gain
    }
    const waver = (gain: GainNode, rate: number, depth: number, from: number, length: number) => {
      const lfo = context.createOscillator()
      const amount = context.createGain()
      lfo.frequency.value = rate
      amount.gain.value = depth
      lfo.connect(amount).connect(gain.gain)
      lfo.start(from)
      lfo.stop(from + length)
      sources.push(lfo)
    }

    const thud = (time: number, level: number, pan: number, dull: number) => {
      tone('triangle', 130, 48, { at: time, length: 0.16, level, pan })
      hiss({ at: time, length: 0.07, level: level * 0.8, pan, filter: 'lowpass', cutoff: dull, cutoffTo: dull / 2 })
      hiss({ at: time + 0.09, length: 0.05, level: level * 0.4, pan, filter: 'bandpass', cutoff: dull * 1.6, q: 1.5 })
    }
    const pulse = (time: number, level: number, pitch: number) => {
      for (const [delay, share] of [[0, 1], [0.17, 0.7]]) {
        tone('sine', pitch, pitch * 0.6, { at: time + delay, length: 0.17, level: level * share })
        tone('triangle', pitch * 2.2, pitch, { at: time + delay, length: 0.1, level: level * share * 0.45 })
      }
    }
    const air = (time: number, length: number, level: number, pan: number, isIn: boolean) => {
      hiss({
        at: time, length, level, pan, panTo: pan * 0.8, attack: length * 0.4, release: length * 0.55,
        filter: 'bandpass', cutoff: isIn ? 750 : 1300, cutoffTo: isIn ? 1700 : 480, q: 1.1
      })
      hiss({ at: time, length, level: level * 0.25, pan, attack: length * 0.5, release: length * 0.4, filter: 'highpass', cutoff: 4500 })
    }
    const murmur = (from: number, until: number, level: number, pan: number) => {
      let time = from
      while (time < until - 0.2) {
        const length = between(0.07, 0.2)
        const formant = pick([850, 1250, 1800, 2500])
        hiss({ at: time, length, level: level * between(0.6, 1), pan, attack: 0.03, filter: 'bandpass', cutoff: formant, cutoffTo: formant * between(0.7, 1.35), q: 5 })
        if (Math.random() < 0.35) hiss({ at: time + length * 0.6, length: 0.09, level: level * 0.3, pan, attack: 0.03, filter: 'highpass', cutoff: 5500 })
        time += length + (Math.random() < 0.18 ? between(0.25, 0.5) : between(0.01, 0.07))
      }
    }
    const throat = (time: number, length: number, from: number, to: number, level: number, pan: number, formant: number) => {
      tone('sawtooth', from, to, { at: time, length, level, pan, attack: 0.025, release: length * 0.6, filter: 'bandpass', cutoff: formant, cutoffTo: formant * 0.8, q: 3 })
      tone('triangle', from, to, { at: time, length, level: level * 0.5, pan, attack: 0.025, release: length * 0.6 })
    }

    const recipes: Record<string, (length: number) => void> = {
      a1: (length) => {
        const count = Math.floor(length / 0.68)
        for (let i = 0; i < count; i++) {
          const near = (i + 1) / count
          thud(at + i * 0.68, 0.08 + 0.75 * near * near, (i % 2 ? 0.12 : -0.12) - 0.75 * (1 - near), 350 + 1500 * near)
        }
      },
      a2: (length) => {
        murmur(at, at + length, 2.4, -0.95)
        murmur(at + 0.35, at + length, 2.2, 0.95)
        hiss({ at, length, level: 0.03, attack: 0.5, release: 0.8, filter: 'bandpass', cutoff: 3000, q: 0.5 })
      },
      a3: (length) => {
        const cycle = 3
        for (let time = 0; time + cycle <= length + 0.01; time += cycle) {
          air(at + time, 1.2, 0.8 + (0.5 * time) / length, 0.65, true)
          air(at + time + 1.3, 1.6, 1.1 + (0.6 * time) / length, 0.8, false)
        }
      },
      a4: (length) => {
        for (let time = 0; time < length - 0.4;) {
          const progress = time / length
          pulse(at + time, 0.5 + 0.4 * progress, 62 + 14 * progress)
          time += 1.05 - 0.62 * progress
        }
      },
      a5: (length) => {
        const edges = { at, length, attack: length * 0.3, release: length * 0.35 }
        tone('sine', 55, 49, { ...edges, level: 0.4, pan: -1 })
        tone('sine', 58.5, 53, { ...edges, level: 0.4, pan: 1 })
        waver(tone('sawtooth', 82, 73, { ...edges, level: 0.22, pan: -0.4, panTo: 0.4, filter: 'lowpass', cutoff: 180, cutoffTo: 420, q: 6 }), 0.35, 0.1, at, length)
        hiss({ ...edges, level: 0.35, pan: 0.3, panTo: -0.3, filter: 'lowpass', cutoff: 160, cutoffTo: 320, q: 2 })
      },
      b1: (length) => {
        hiss({ at, length, level: 0.5, attack: 0.05, release: length * 0.8, filter: 'lowpass', cutoff: 5000, cutoffTo: 90, q: 0.8 })
        tone('sine', 415, 392, { at, length, level: 0.12, pan: -0.7, attack: 0.3, release: length * 0.7 })
        tone('sine', 419, 330, { at, length, level: 0.12, pan: 0.7, attack: 0.3, release: length * 0.7 })
      },
      b2: (length) => {
        const edges = { at, length, attack: 0.4, release: 0.8 }
        tone('sine', 5200, 5200, { ...edges, level: 0.07, pan: -0.9 })
        tone('sine', 5236, 5236, { ...edges, level: 0.07, pan: 0.9 })
        waver(tone('sine', 3170, 3150, { ...edges, level: 0.04 }), 0.6, 0.02, at, length)
        hiss({ ...edges, level: 0.35, filter: 'lowpass', cutoff: 220 })
      },
      b3: (length) => {
        for (let time = 0; time < length - 0.35; time += 0.42) pulse(at + time, 0.95, 84)
        const edges = { at, length, attack: 0.3, release: 0.4 }
        waver(tone('sawtooth', 58, 78, { ...edges, level: 0.35, pan: -0.5, filter: 'lowpass', cutoff: 260, cutoffTo: 900, q: 4 }), 23, 0.18, at, length)
        waver(tone('square', 61, 83, { ...edges, level: 0.18, pan: 0.5, filter: 'lowpass', cutoff: 260, cutoffTo: 700, q: 4 }), 29, 0.1, at, length)
      },
      b4: (length) => {
        for (let time = 0; time < length - 0.4;) {
          const side = Math.random() < 0.5 ? -1 : 1
          const count = pick([2, 3, 4])
          for (let i = 0; i < count && time < length - 0.3; i++, time += 0.34) thud(at + time, 0.35 + 0.15 * i, side * between(0.75, 1), 900)
          if (time < length - 1) murmur(at + time, at + time + 0.55, 1.6, -side)
          time += between(0.7, 1.3)
        }
      },
      b5: (length) => {
        for (let time = 0; time < length - 0.6;) {
          const count = pick([2, 3, 4])
          for (let i = 0; i < count && time < length - 0.3; i++, time += 0.27) {
            throat(at + time, 0.2, 430 - 25 * i, 330 - 25 * i, 0.95, -0.25, 1000)
          }
          if (time < length - 0.9) air(at + time, 0.8, 0.9, -0.2, true)
          time += between(0.9, 1.3)
        }
      },
      b6: (length) => {
        const fall = length * 0.8
        tone('sine', 640, 55, { at, length: fall, level: 0.4, pan: -0.6, panTo: 0.6, attack: 0.1, release: fall * 0.3 })
        hiss({ at, length: fall, level: 0.35, attack: 0.2, release: fall * 0.4, filter: 'lowpass', cutoff: 3500, cutoffTo: 110 })
        for (let time = 0, wait = 0.5; time < fall - 0.4; time += wait, wait *= 1.35) pulse(at + time, 0.6 * (1 - time / length), 60)
        tone('sine', 88, 32, { at: at + fall, length: length * 0.2, level: 0.95 })
        hiss({ at: at + fall, length: length * 0.15, level: 0.6, filter: 'lowpass', cutoff: 420, cutoffTo: 90 })
      },
      b7: (length) => {
        for (let time = 0, i = 0; time < length - 0.25; time += 0.21, i++) thud(at + time, 0.5, i % 2 ? 0.3 : -0.3, 1500)
        for (let time = 0, isIn = true; time < length - 0.25; time += 0.29, isIn = !isIn) air(at + time, 0.28, 0.75, 0, isIn)
      },
      b8: (length) => {
        for (const [pan, pitch, formant, delay] of [[-0.95, 310, 1100, 0], [0.9, 415, 1350, 0.3], [-0.3, 520, 1600, 0.75], [0.4, 245, 850, 1.1]]) {
          for (let time = delay; time < length - 0.4;) {
            const count = pick([4, 5, 6, 7])
            for (let i = 0; i < count && time < length - 0.2; i++, time += 0.145) {
              throat(at + time, 0.11, pitch * (1.25 - 0.05 * i), pitch * (1.08 - 0.05 * i), 0.42, pan, formant)
            }
            time += between(0.25, 0.7)
          }
        }
      },
      b9: (length) => {
        for (const [pitch, pan] of [[932, -0.8], [988, 0.8], [1397, -0.3], [1480, 0.3]]) {
          waver(tone('sawtooth', pitch, pitch * 1.06, {
            at, length: Math.min(length, 1.6), level: 0.16, pan, attack: 0.01, release: 1.2, filter: 'highpass', cutoff: 700
          }), 13, 0.07, at, 1.6)
        }
        for (let time = Math.min(0.9, length / 3); time < length - 0.05; time += between(0.025, 0.09)) {
          hiss({ at: at + time, length: 0.018, level: between(0.6, 1.5), pan: Math.sin(time * 2.4), attack: 0.002, filter: 'bandpass', cutoff: between(2500, 5200), q: 5 })
        }
      },
      b10: (length) => {
        for (let time = 0, i = 0; time < length - 0.08; i++) {
          const progress = time / length
          tone('square', i % 4 ? 1100 : 1650, i % 4 ? 900 : 1300, { at: at + time, length: 0.035, level: 0.35, pan: i % 2 ? 0.9 : -0.9, filter: 'bandpass', cutoff: 1800, q: 1.5 })
          if (i % 2 === 0) tone('sine', 98, 70, { at: at + time, length: 0.09, level: 0.5 })
          time += 0.25 - 0.14 * progress
        }
        tone('triangle', 196, 392, { at, length, level: 0.14, attack: length * 0.5, release: 0.2, pan: -0.5, panTo: 0.5 })
      },
      c1: () => {
        for (const [delay, pitch, pan] of [[0, 523.25, -0.9], [0.6, 659.25, 0.9], [1.2, 783.99, 0]]) {
          tone('sine', pitch, pitch, { at: at + delay, length: 1, level: 0.3, pan, attack: 0.03, release: 0.95 })
          tone('sine', pitch * 2, pitch * 2, { at: at + delay, length: 0.6, level: 0.07, pan, attack: 0.03, release: 0.55 })
        }
      }
    }
    const lengths: Record<string, number> = { a1: 6.8, a2: 6, a3: 9, a4: 10, a5: 9, c1: 2.2 }

    if (!Object.hasOwn(recipes, code)) return null
    const duration = lengths[code] ?? Math.min(60, Math.max(1, seconds ?? 6))
    recipes[code](duration)
    return {
      duration,
      stop: (time) => {
        for (const source of sources) {
          try {
            source.stop(time)
          } catch {
            // It never started, or it is over
          }
        }
      }
    }
  }
}
