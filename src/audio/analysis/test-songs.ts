/** Arrangements with a known tempo and key, played by synthesized instruments, for the tests. */

import type { MusicalKey } from '../../shared/harmony'
import { MUSICAL_KEYS } from '../../shared/harmony'
import { createRandom, RATE } from './test-signals'
import type { Chord } from './test-signals'

type Voice = 'kick' | 'snare' | 'rim' | 'hat' | 'ride' | 'tom' | 'bass' | 'stab' | 'arp' | 'lead' | 'pad'

/**
 * One character per step: `x` is loud, `o` is soft and anything else is a rest.
 * Each voice repeats on its own, so voices of different lengths cross each other.
 */
export interface Groove {
  /** Steps per beat. */
  grid: number
  /** Beats that each chord lasts. */
  chordBeats: number
  voices: Partial<Record<Voice, string>>
}

export interface Song {
  name: string
  groove: Groove
  bpm: number
  key: MusicalKey
  progression: Chord[]
  seed: number
  seconds?: number
  /** Furthest that a hit falls from the grid, in seconds. */
  sway?: number
  /** How much the speed wanders around the tempo, as a fraction. */
  drift?: number
  /** Level of the echoes of the room. */
  room?: number
  hiss?: number
  /** Semitones away from 440 Hz. */
  detune?: number
  /** The second kit is deeper, longer and darker; the third has a dry kick, a clap and metal hats. */
  kit?: 0 | 1 | 2
  rate?: number
  /** Other tempos that a listener could tap to with equal reason. */
  orBpm?: number[]
  /** Another key with the same notes and no cadence that decides. */
  orKey?: MusicalKey
}

const LEVEL: Record<Voice, number> = {
  kick: 0.8, snare: 0.5, rim: 0.3, hat: 0.22, ride: 0.2, tom: 0.5, bass: 0.4, stab: 0.14, arp: 0.2, lead: 0.22, pad: 0.07
}

export function play(song: Song): Float32Array<ArrayBuffer> {
  const { groove, bpm, key, progression, seconds = 30, sway = 0.008, drift = 0.004, room = 0.2, hiss = 0.003 } = song
  const { detune = 0, kit = 0, rate = RATE } = song
  const random = createRandom(song.seed)
  const out = new Float32Array(Math.round(seconds * rate))
  const tonic = MUSICAL_KEYS.indexOf(key) % 12
  const step = 60 / bpm / groove.grid
  // The speed drifts slowly around the tempo, without changing the average
  const timeOf = (index: number) => {
    const t = 0.1 + index * step
    return t + (drift * 7) / (2 * Math.PI) * Math.sin((2 * Math.PI * t) / 7)
  }
  const frequencyOf = (note: number) => 440 * 2 ** ((tonic + note + detune - 9) / 12)

  const tone = (at: number, note: number, length: number, level: number, overtones: number, attack: number, decay: number) => {
    const start = Math.round(at * rate)
    const count = Math.min(out.length - start, Math.round(length * rate))
    for (let overtone = 1; overtone <= overtones; overtone++) {
      const frequency = frequencyOf(note) * overtone
      if (frequency > rate * 0.45) break
      const turn = 2 * Math.cos((2 * Math.PI * frequency) / rate)
      const phase = random() * 2 * Math.PI
      let previous = Math.sin(phase - (2 * Math.PI * frequency) / rate)
      let current = Math.sin(phase)
      const partial = level / overtone ** 1.2
      for (let i = 0; i < count; i++) {
        const t = i / rate
        if (start + i >= 0) {
          out[start + i] += partial * current * Math.min(1, t / attack, (length - t) / 0.02) * Math.exp((-t * (1 + overtone * 0.3)) / decay)
        }
        ;[previous, current] = [current, turn * current - previous]
      }
    }
  }
  const hit = (at: number, voice: Voice, level: number) => {
    const start = Math.round(at * rate)
    const deep = kit === 1
    const electric = kit === 2
    const decay = {
      kick: deep ? 0.18 : electric ? 0.07 : 0.1,
      snare: deep ? 0.12 : electric ? 0.09 : 0.07,
      rim: 0.015,
      hat: deep ? 0.05 : electric ? 0.035 : 0.025,
      ride: electric ? 0.12 : 0.18,
      tom: electric ? 0.22 : 0.16
    }[voice as 'kick']
    let last = 0
    for (let i = 0; i < decay * 6 * rate && start + i < out.length; i++) {
      if (start + i < 0) continue
      const t = i / rate
      const white = random() * 2 - 1
      // The difference between neighbours leaves only the bright part of the noise
      const bright = (white - last) * 0.6
      last = white
      const sine = (frequency: number) => Math.sin(2 * Math.PI * frequency * t)
      const metal = () => Math.sign(sine(2430)) + Math.sign(sine(3270)) + Math.sign(sine(4110))
      // Several hands, a hundredth of a second apart
      const clap = () => white * (t < 0.03 ? 1 - (t % 0.01) * 80 : 0.8)
      const body = electric ? {
        kick: () => Math.sin(2 * Math.PI * (62 * t + 2 * (1 - Math.exp(-t * 60)))) + (t < 0.002 ? white * 0.6 : 0),
        snare: clap,
        rim: () => sine(2100) + 0.5 * sine(1150),
        hat: () => 0.2 * metal() + 0.4 * bright,
        ride: () => 0.2 * metal() + 0.2 * bright,
        tom: () => Math.sin(2 * Math.PI * (98 * t + 2.5 * (1 - Math.exp(-t * 18))))
      }[voice as 'kick']() : {
        kick: () => Math.sin(2 * Math.PI * ((deep ? 45 : 55) * t + 3 * (1 - Math.exp(-t * 40)))) + (t < 0.004 ? white * 0.4 : 0),
        snare: () => 0.6 * (deep ? white : (white + bright) / 2) + 0.5 * sine(deep ? 165 : 210) * Math.exp(-t * 15),
        rim: () => sine(1700) + 0.4 * sine(820),
        hat: () => bright,
        ride: () => 0.5 * bright + 0.2 * (sine(3150) + sine(4370) + sine(5230)),
        tom: () => Math.sin(2 * Math.PI * ((deep ? 85 : 120) * t + 1.5 * (1 - Math.exp(-t * 25))))
      }[voice as 'kick']()
      out[start + i] += body * Math.exp(-t / decay) * level
    }
  }

  let climbed = 0
  for (let index = 0; timeOf(index) < seconds; index++) {
    const chord = progression[Math.floor(index / groove.grid / groove.chordBeats) % progression.length]
    for (const [name, pattern] of Object.entries(groove.voices)) {
      const voice = name as Voice
      const mark = pattern[index % pattern.length]
      if (mark !== 'x' && mark !== 'o') continue
      const at = timeOf(index) + (random() + random() - 1) * sway
      const level = LEVEL[voice] * (mark === 'x' ? 1 : 0.4) * (0.85 + random() * 0.3)
      const rest = pattern.slice(index % pattern.length + 1).search(/[xo]/)
      const length = step * (rest === -1 ? pattern.length - (index % pattern.length) : rest + 1)
      if (voice === 'bass') tone(at, chord[0] - 24, Math.min(length, 0.5), level, 5, 0.005, 0.5)
      else if (voice === 'stab') for (const note of chord) tone(at, note, Math.min(length, 0.9), level, 7, 0.005, 0.5)
      else if (voice === 'pad') for (const note of [chord[0] - 12, ...chord]) tone(at, note, length, level, 6, 0.15, 30)
      else if (voice === 'arp') {
        tone(at, chord[climbed % chord.length] + (climbed % 2) * 12, length * 1.5, level, 6, 0.005, 0.4)
        climbed++
      }
      else if (voice === 'lead') tone(at, chord[Math.floor(random() * chord.length)] + 12, length, level, 5, 0.03, 1.5)
      else hit(at, voice, level)
    }
  }

  // A few combs of unrelated lengths make a simple room
  if (room > 0) {
    const dry = Float32Array.from(out)
    for (const delay of [0.0297, 0.0411, 0.0533, 0.0671]) {
      const length = Math.round(delay * rate)
      const line = new Float32Array(length)
      for (let i = 0; i < out.length; i++) {
        const echo = line[i % length]
        out[i] += echo * room
        line[i % length] = dry[i] + echo * 0.78
      }
    }
  }
  for (let i = 0; i < out.length; i++) out[i] += (random() * 2 - 1) * hiss
  return out
}

/** Degrees in semitones from the tonic. The name says the mode. */
export const PROGRESSIONS = {
  majorCadence: [[0, 4, 7], [5, 9, 12], [7, 11, 14], [0, 4, 7]],
  majorPop: [[0, 4, 7], [7, 11, 14], [9, 12, 16], [5, 9, 12]],
  majorJazz: [[2, 5, 9, 12], [7, 11, 14, 17], [0, 4, 7, 11], [9, 12, 16, 19]],
  majorRock: [[0, 4, 7], [10, 14, 17], [5, 9, 12], [0, 4, 7]],
  majorSoul: [[0, 4, 7, 11], [4, 7, 11, 14], [5, 9, 12, 16], [7, 12, 14, 17]],
  minorCadence: [[0, 3, 7], [5, 8, 12], [7, 11, 14], [0, 3, 7]],
  minorNatural: [[0, 3, 7], [8, 12, 15], [5, 8, 12], [7, 10, 14]],
  /** The same four chords as a major key that starts elsewhere. */
  minorLoop: [[0, 3, 7], [8, 12, 15], [3, 7, 10], [10, 14, 17]],
  minorDorian: [[0, 3, 7], [5, 9, 12], [0, 3, 7, 10], [10, 14, 17]],
  minorDiminished: [[0, 3, 7], [2, 5, 8], [7, 11, 14, 17], [0, 3, 7]],
  minorNeapolitan: [[0, 3, 7], [1, 5, 8], [7, 11, 14], [0, 3, 7]],
  /** A held minor chord with a semitone and a tritone rubbing against it. */
  minorDissonant: [[0, 3, 7, 13], [0, 3, 6, 11], [0, 3, 7, 8], [0, 6, 7, 11]],
  minorHorror: [[0, 3, 7], [0, 1, 7], [0, 3, 8, 11], [0, 3, 6]]
} satisfies Record<string, Chord[]>

/** Songs used to choose the numbers of the analysis. */
const GROOVES: Record<string, Groove & { bpms?: number[] }> = {
  rock: { grid: 4, chordBeats: 4, voices: {
    kick: 'x.......x.......', snare: '....x.......x...', hat: 'x.x.x.x.x.x.x.x.', bass: 'x.x.x.x.', pad: 'x...............' } },
  busyRock: { grid: 4, chordBeats: 4, voices: {
    kick: 'x.....x.x.x.....', snare: '....x.......x...', hat: 'x.o.x.o.', bass: 'x.....x.x.x.....', stab: 'x.......x.....x.' } },
  funk: { bpms: [70, 92, 118], grid: 4, chordBeats: 4, voices: {
    kick: 'x..x..x...x.....', snare: '....x..o.o..x..o', hat: 'xoxo', bass: 'x..x..x...x..x..', stab: '..x...x...x..x..' } },
  house: { grid: 4, chordBeats: 8, voices: {
    kick: 'x...', snare: '....x...', hat: '..x.', bass: '..x.', stab: '..x..x..' } },
  breakbeat: { grid: 4, chordBeats: 8, voices: {
    kick: 'x.........x.....', snare: '....x.......x...', hat: 'x.x.', bass: 'x.........x.....', pad: 'x...............................' } },
  offbeatDrums: { grid: 4, chordBeats: 4, voices: {
    snare: '..o...x.', hat: '..x.', bass: 'x...', stab: 'x.......' } },
  swing: { grid: 3, chordBeats: 4, voices: {
    ride: 'x..x.o', hat: '...x..', kick: 'o..', bass: 'x..', stab: '..x...x.....' } },
  waltz: { grid: 2, chordBeats: 3, voices: {
    kick: 'x.....', snare: '..o.o.', bass: 'x.....', stab: '..x.x.', lead: 'x...x.x.x.x.' } },
  polyrhythm: { grid: 4, chordBeats: 4, voices: {
    kick: 'x...', tom: 'x..x..', hat: 'o.o.', bass: 'x.......', pad: 'x...............' } },
  threeOverTwo: { grid: 6, chordBeats: 4, voices: {
    kick: 'x.....', rim: 'x...', snare: '......x.....', bass: 'x.....x.....', arp: 'x..' } },
  score: { grid: 2, chordBeats: 4, voices: {
    bass: 'x.......', arp: 'x', pad: 'x.......', lead: 'x...x.x.x.......' } },
  pianoAlone: { grid: 2, chordBeats: 4, voices: {
    bass: 'x...x...', stab: '..x...x.', lead: 'x.x.x...x...x.xx' } }
}

const TEMPOS = [70, 92, 118, 140, 165, 178]
const MAJORS = [PROGRESSIONS.majorCadence, PROGRESSIONS.majorPop, PROGRESSIONS.majorJazz]
const MINORS = [PROGRESSIONS.minorCadence, PROGRESSIONS.minorNatural, PROGRESSIONS.minorDiminished, PROGRESSIONS.minorDissonant]

export const CALIBRATION: Song[] = Object.entries(GROOVES).flatMap(([name, groove], row) =>
  (groove.bpms ?? TEMPOS).map((bpm, column) => {
    const index = row * TEMPOS.length + column
    const isMinor = index % 2 === 1
    const progressions = isMinor ? MINORS : MAJORS
    return {
      name: `${name} ${bpm}`,
      groove,
      bpm,
      key: MUSICAL_KEYS[((index * 7) % 12) + (isMinor ? 12 : 0)],
      progression: progressions[(index >> 1) % progressions.length],
      seed: 100 + index,
      sway: [0.004, 0.012, 0.02][index % 3],
      room: [0, 0.15, 0.3][(index >> 1) % 3],
      detune: [0, 0.2, -0.3][(index >> 2) % 3]
    }
  })
)

const { majorSoul, majorRock, majorPop, majorJazz, majorCadence } = PROGRESSIONS
const { minorLoop, minorDorian, minorNeapolitan, minorHorror, minorNatural, minorCadence } = PROGRESSIONS

/**
 * Songs that never took part in choosing a number: other rhythms, speeds,
 * drum kit, chords and sample rate. Do not tune the analysis with them.
 */
export const HELD_OUT: Song[] = [
  { name: 'disco', bpm: 122, key: 'Gm', progression: minorDorian, groove: { grid: 4, chordBeats: 4, voices: {
    kick: 'x...', snare: '....x...', hat: 'oox.', bass: 'x.x.', stab: '...x..x.' } } },
  { name: 'backbeat on every beat', bpm: 134, key: 'E', progression: majorSoul, groove: { grid: 4, chordBeats: 4, voices: {
    kick: 'x.....x.x.......', snare: 'x...', bass: 'x...x.x.', stab: 'x...', lead: 'x.....x...x.....' } } },
  { name: 'train beat', bpm: 172, key: 'G', progression: majorCadence, groove: { grid: 4, chordBeats: 4, voices: {
    kick: 'x...', snare: 'o.x.', bass: 'x.......', stab: '....x...' } } },
  { name: 'broken drums', bpm: 168, key: 'F#m', progression: minorNatural, groove: { grid: 4, chordBeats: 8, voices: {
    kick: 'x.x.......xx....x.x.......x.....', snare: '....x..o.o..x..o....x..o.o....x.', ride: 'x.x.', bass: 'x.......x.x.....' } } },
  { name: 'fast metal', bpm: 186, key: 'Em', progression: minorNeapolitan, groove: { grid: 4, chordBeats: 4, voices: {
    kick: 'x.x.', snare: '....x...', hat: 'x...', bass: 'x.x.', stab: 'x.......x.x.....' } } },
  { name: 'slow blues in triplets', bpm: 63, key: 'A', progression: majorRock, groove: { grid: 3, chordBeats: 4, voices: {
    kick: 'x.....x.o...', snare: '...x.....x..', hat: 'x', bass: 'x....xx....x', stab: 'x...........' } } },
  { name: 'shuffle', bpm: 126, key: 'Bb', progression: majorRock, groove: { grid: 3, chordBeats: 4, voices: {
    kick: 'x..x..', snare: '...x..', hat: 'x.x', bass: 'x.xx.x', stab: 'x.....' } } },
  { name: 'slow heavy drums', bpm: 66, key: 'Cm', progression: minorHorror, groove: { grid: 4, chordBeats: 4, voices: {
    kick: 'x.....x.x.......', snare: '....x.......x...', ride: 'x...', bass: 'x.....x.x.......', pad: 'x...............' } } },
  { name: 'bossa', bpm: 132, key: 'Db', progression: majorJazz, groove: { grid: 2, chordBeats: 4, voices: {
    kick: 'x..xx..x', rim: 'x..x..x...x..x..', hat: 'o', bass: 'x..xx..x', stab: 'x..x..x.' } } },
  { name: 'reggae', bpm: 146, key: 'Am', progression: minorDorian, orBpm: [73], groove: { grid: 2, chordBeats: 4, voices: {
    kick: '....x...', snare: '....x...', hat: 'x.', stab: '..x.', bass: 'x.xx....' } } },
  { name: 'half-time', bpm: 150, key: 'Dm', progression: minorCadence, orBpm: [75], groove: { grid: 4, chordBeats: 8, voices: {
    kick: 'x.............x.....x...........', snare: '................x...............', hat: 'x.', bass: 'x...............' } } },
  { name: 'tango', bpm: 116, key: 'Bm', progression: minorCadence, orBpm: [58], groove: { grid: 4, chordBeats: 4, voices: {
    bass: 'x...x...', stab: 'x...x...x...x.x.', lead: 'x.......x...x.x.' } } },
  { name: 'march', bpm: 108, key: 'F', progression: majorCadence, groove: { grid: 4, chordBeats: 4, voices: {
    kick: 'x.......', snare: 'x.oox.oox.oox.x.', bass: 'x.......', stab: '....x...' } } },
  { name: 'fast waltz', bpm: 174, key: 'Ebm', progression: minorNatural, groove: { grid: 2, chordBeats: 6, voices: {
    kick: 'x.....', hat: '..x.x.', bass: 'x.....', stab: '..x.x.', lead: 'x...x.x.....' } } },
  { name: 'slow waltz without drums', bpm: 84, key: 'Ab', progression: majorPop, groove: { grid: 2, chordBeats: 3, voices: {
    bass: 'x.....', stab: '..x.x.', lead: 'x...x.' } } },
  { name: 'pulsing strings', bpm: 97, key: 'Fm', progression: minorNeapolitan, orBpm: [194], groove: { grid: 2, chordBeats: 4, voices: {
    stab: 'xooooooo', bass: 'x...x...', lead: 'x.....x.' } } },
  { name: 'music box', bpm: 76, key: 'C#m', progression: minorLoop, orBpm: [152], orKey: 'E', groove: { grid: 4, chordBeats: 4, voices: {
    arp: 'x.', bass: 'x.......' } } },
  { name: 'five against four', bpm: 104, key: 'D', progression: majorSoul, groove: { grid: 20, chordBeats: 4, voices: {
    kick: `x${'.'.repeat(19)}`, rim: `x${'.'.repeat(15)}`, snare: `${'.'.repeat(20)}x${'.'.repeat(19)}`,
    bass: `x${'.'.repeat(39)}` } } },
  { name: 'drums only off the beat', bpm: 158, key: 'B', progression: majorPop, groove: { grid: 4, chordBeats: 4, voices: {
    hat: '..x.', rim: '......x.', bass: 'x...', stab: 'x...............', lead: 'x...x...x.......' } } },
  { name: 'electro', bpm: 128, key: 'G#m', progression: minorHorror, groove: { grid: 4, chordBeats: 8, voices: {
    kick: 'x.....x...x.....', snare: '....x.......x...', hat: 'xoxo', bass: 'x.xx..x.', arp: 'x' } } }
].map((song, index) => ({
  seed: 900 + index,
  kit: (index % 3 === 0 ? 0 : 1) as 0 | 1,
  sway: [0.006, 0.015, 0.01][index % 3],
  drift: [0.002, 0.006, 0.01][(index >> 1) % 3],
  room: [0.1, 0.35, 0.22, 0][index % 4],
  hiss: [0.002, 0.02][index % 2],
  detune: [0.1, -0.2, 0.35, 0][index % 4],
  // 44.1 kHz reduced four times
  rate: index % 2 === 0 ? 11_025 : RATE,
  ...(song as Omit<Song, 'seed'>)
}))
