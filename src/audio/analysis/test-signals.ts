/** Synthesized sounds with a known pulse and key, for the tests. */

export const RATE = 12_000

const create = (seconds: number) => new Float32Array(Math.round(seconds * RATE))

/** The same sequence in every run (mulberry32). */
export function createRandom(seed: number): () => number {
  let state = seed
  return () => {
    state = (state + 0x6d2b79f5) | 0
    let t = Math.imul(state ^ (state >>> 15), 1 | state)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

export function mix(...signals: Float32Array[]): Float32Array {
  return signals[0].map((_, i) => signals.reduce((sum, signal) => sum + (signal[i] ?? 0), 0))
}

export const silence = (seconds: number) => create(seconds)

export function noise(seconds: number, seed = 1, level = 0.3): Float32Array {
  const random = createRandom(seed)
  return create(seconds).map(() => (random() * 2 - 1) * level)
}

type Hit = 'click' | 'kick' | 'snare' | 'hat'

function strike(out: Float32Array, at: number, hit: Hit, level: number, random: () => number): void {
  const start = Math.round(at * RATE)
  const decay = { click: 0.01, kick: 0.12, snare: 0.08, hat: 0.03 }[hit]
  for (let i = 0; i < decay * 6 * RATE && start + i < out.length; i++) {
    const t = i / RATE
    const hiss = random() * 2 - 1
    const body = {
      click: Math.sin(2 * Math.PI * 1500 * t),
      kick: Math.sin(2 * Math.PI * (50 * t + 4 * (1 - Math.exp(-t * 30)))),
      snare: 0.5 * hiss + 0.5 * Math.sin(2 * Math.PI * 190 * t),
      hat: hiss * 0.5
    }[hit]
    out[start + i] += body * Math.exp(-t / decay) * level
  }
}

export function clicks(bpm: number, seconds: number): Float32Array {
  const out = create(seconds)
  const random = createRandom(1)
  for (let at = 0.1; at < seconds; at += 60 / bpm) strike(out, at, 'click', 0.8, random)
  return out
}

/** Kick, snare and hats in eighths, each hit up to `sway` seconds off the grid. */
export function drums(bpm: number, seconds: number, sway = 0): Float32Array {
  const out = create(seconds)
  const random = createRandom(2)
  const eighth = 30 / bpm
  for (let i = 0; i * eighth < seconds; i++) {
    const at = Math.max(0, i * eighth + (random() * 2 - 1) * sway)
    strike(out, at, 'hat', 0.35, random)
    if (i % 4 === 0) strike(out, at, 'kick', 0.8, random)
    if (i % 4 === 2) strike(out, at, 'snare', 0.6, random)
  }
  return out
}

/** Hiss with drops at random times. */
export function rain(seconds: number, seed = 3): Float32Array {
  const random = createRandom(seed)
  const out = noise(seconds, seed, 0.1)
  for (let at = 0; at < seconds; at += -Math.log(1 - random()) / 6) strike(out, at, 'click', 0.2 + random() * 0.4, random)
  return out
}

/** Hiss through a resonance that wanders up and down. */
export function wind(seconds: number, seed = 4): Float32Array {
  const random = createRandom(seed)
  let [low, band, target, center] = [0, 0, 400, 400]
  return create(seconds).map((_, i) => {
    if (i % RATE === 0) target = 200 + random() * 700
    center += (target - center) / RATE
    const f = 2 * Math.sin((Math.PI * center) / RATE)
    low += f * band
    band += f * ((random() * 2 - 1) * 0.2 - low - 0.3 * band)
    return band * 0.4
  })
}

/** Semitones from the tonic. */
export type Chord = number[]
export const MAJOR_PROGRESSIONS: Chord[][] = [
  [[0, 4, 7], [5, 9, 12], [7, 11, 14], [0, 4, 7]], // I IV V I
  [[0, 4, 7], [7, 11, 14], [9, 12, 16], [5, 9, 12]] // I V vi IV
]
export const MINOR_PROGRESSIONS: Chord[][] = [
  [[0, 3, 7], [5, 8, 12], [7, 11, 14], [0, 3, 7]], // i iv V i
  [[0, 3, 7], [8, 12, 15], [5, 8, 12], [7, 10, 14]] // i VI iv v
]

/** Chords with a bass and natural overtones. `tonic` is a pitch class from C; `detune` is in semitones. */
export function chords(
  tonic: number,
  progression: Chord[],
  { seconds = 24, beat = 1, detune = 0, attack = 0.02 } = {}
): Float32Array {
  const cycle = create(progression.length * beat)
  progression.forEach((chord, index) => {
    const start = Math.round(index * beat * RATE)
    for (const note of [chord[0] - 12, ...chord]) {
      const frequency = 440 * 2 ** ((tonic + note + detune - 9) / 12)
      for (let overtone = 1; overtone <= 6 && frequency * overtone < RATE / 2; overtone++) {
        const step = (2 * Math.PI * frequency * overtone) / RATE
        const turn = 2 * Math.cos(step)
        const level = 0.12 / overtone ** 1.3
        // Each sample of a sine follows from the two before it: much faster than Math.sin
        let [previous, current] = [-Math.sin(step), 0]
        for (let i = 0; i < beat * RATE && start + i < cycle.length; i++) {
          const t = i / RATE
          cycle[start + i] += level * current * Math.min(1, t / attack, (beat - t) / 0.02) * (1 - t / (beat * 2))
          ;[previous, current] = [current, turn * current - previous]
        }
      }
    }
  })
  return create(seconds).map((_, i) => cycle[i % cycle.length])
}

/** Notes held from start to end. */
export function drone(frequencies: number[], seconds: number): Float32Array {
  return create(seconds).map((_, i) => frequencies.reduce((sum, f) => sum + 0.2 * Math.sin((2 * Math.PI * f * i) / RATE), 0))
}
