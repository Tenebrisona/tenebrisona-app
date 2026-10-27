/**
 * More rhythms for the choice between a tempo, its half and its double. The two
 * sets share no pattern, seed or drum kit. One try at a new choice was adjusted with the
 * first and refused by the second, so the next one needs new rhythms to measure with.
 */

import { MUSICAL_KEYS } from '../../shared/harmony'
import { PROGRESSIONS } from './test-songs'
import type { Groove, Song } from './test-songs'

/** `isHalfTime`: the drums play at half the speed, so a listener could tap to either. */
export type Rhythm = Groove & { bpms: number[]; isHalfTime?: boolean }

const ALL = [70, 92, 118, 140, 165, 178]
const SLOW = [70, 92, 118]
const FAST = [140, 165, 178]

/** Rhythms that choose the numbers of the analysis. */
const TRAINING_RHYTHMS: Record<string, Rhythm> = {
  'plain rock': { bpms: ALL, grid: 4, chordBeats: 4, voices: {
    kick: 'x.......x.......', snare: '....x...', ride: 'x.x.', bass: 'x.......x.x.....', stab: 'x...............' } },
  'driving rock': { bpms: ALL, grid: 4, chordBeats: 4, voices: {
    kick: 'x.x.....x.x.....', snare: '....x...', hat: 'x.x.', bass: 'x.x.', lead: 'x...x.x.....x...' } },
  'quarter hats': { bpms: FAST, grid: 4, chordBeats: 4, voices: {
    kick: 'x.......x.x.....', snare: '....x...', hat: 'x...', bass: 'x.x.', pad: 'x...............' } },
  'slow ballad': { bpms: SLOW, grid: 4, chordBeats: 4, voices: {
    kick: 'x.......x.....x.', snare: '....x...', hat: 'x.o.', pad: 'x...............', arp: 'x.x.' } },
  'slow funk': { bpms: SLOW, grid: 4, chordBeats: 4, voices: {
    kick: 'x.x....x..x.....', snare: '....x..o.o..x...', hat: 'xoxo', bass: 'x.x....x..x...x.' } },
  'lazy beat': { bpms: [70, 92], grid: 4, chordBeats: 8, voices: {
    kick: 'x......x..x.....', snare: '....x...', hat: 'x.x.x.x.x.x.x.xx', bass: 'x......x..x.....', stab: 'x...............' } },
  'kick on every beat': { bpms: [92, 118, ...FAST], grid: 4, chordBeats: 4, voices: {
    kick: 'x...', snare: '....x...', hat: 'o.x.', bass: 'x.xx', stab: '..x.....' } },
  'only kicks and hats': { bpms: [118, ...FAST], grid: 4, chordBeats: 8, voices: {
    kick: 'x...', hat: '..x.', bass: '.xxx', pad: 'x...............' } },
  'swing trio': { bpms: [92, 118, ...FAST], grid: 3, chordBeats: 4, voices: {
    ride: 'x..x.x', hat: '...x..', bass: 'x..', lead: 'x....xx..x..' } },
  'swing comping': { bpms: [118, ...FAST], grid: 3, chordBeats: 8, voices: {
    ride: 'x..x.o', hat: '...o..', snare: '.....o......', bass: 'x..', stab: 'x....x......' } },
  'loud shuffle': { bpms: [70, 92, 118, 140], grid: 3, chordBeats: 4, voices: {
    kick: 'x.....', snare: '...x..', ride: 'x.x', bass: 'x.xx.x', stab: 'x...........' } },
  'triplet ballad': { bpms: [70, 92], grid: 3, chordBeats: 4, voices: {
    kick: 'x.......x...', snare: '...x..', hat: 'x', bass: 'x.....x.....', pad: 'x...........' } },
  'swing in three': { bpms: [118, ...FAST], grid: 3, chordBeats: 3, voices: {
    ride: 'x..x.xx..', kick: 'x........', bass: 'x........', stab: '...x..x..' } },
  'fast breaks': { bpms: [165, 178], grid: 4, chordBeats: 8, voices: {
    kick: 'x.x.......x.....', snare: '....x..o....x..o', hat: 'x.x.', bass: 'x...............' } },
  'syncopated snare': { bpms: [92, 118], grid: 4, chordBeats: 4, voices: {
    kick: 'x.......', snare: '...x..x.', hat: 'x.x.', bass: 'x.....x.' } },
  'half-time drums': { bpms: [140, 165], isHalfTime: true, grid: 4, chordBeats: 4, voices: {
    kick: 'x.........x.....', snare: '........x.......', hat: 'x.x.', bass: 'x.........x.....' } },
  'low drums': { bpms: ALL, grid: 4, chordBeats: 8, voices: {
    kick: 'x...............', tom: 'x...x...x...x.x.', hat: '....x...', pad: 'x...............' } },
  'walking bass and piano': { bpms: ALL, grid: 2, chordBeats: 4, voices: {
    bass: 'x.', stab: '...x..x.', lead: 'x.xxx...' } }
}

/** Rhythms that only measure. Do not adjust the analysis to them. */
const EVALUATION_RHYTHMS: Record<string, Rhythm> = {
  'pop rock': { bpms: ALL, grid: 4, chordBeats: 4, voices: {
    kick: 'x.......x.x.....', snare: '....x.......x...', hat: 'x.x.', bass: 'x.x.x.x.', stab: 'x.....x.........' } },
  'motown': { bpms: ALL, grid: 4, chordBeats: 4, voices: {
    kick: 'x.....x.x.....x.', snare: '....x...', hat: '..x.', bass: 'x.....x.x...x.x.', stab: '....x...' } },
  'ballad with ride': { bpms: SLOW, grid: 4, chordBeats: 4, voices: {
    kick: 'x.........x.....', snare: '....x.......x...', ride: 'x.x.', pad: 'x...............', lead: 'x.....x.x.......' } },
  'soul in sixteenths': { bpms: SLOW, grid: 4, chordBeats: 4, voices: {
    kick: 'x.....xx..x.....', snare: '....x..o....x..o', hat: 'x.xx', bass: 'x.....xx..x...x.', stab: '......x.........' } },
  'hip hop': { bpms: [70, 92], grid: 4, chordBeats: 8, voices: {
    kick: 'x..x......xx....', snare: '....x...', hat: 'x.x.x.xxx.x.x.x.', bass: 'x..x......x.....', arp: '..x...x.' } },
  'techno': { bpms: [118, ...FAST], grid: 4, chordBeats: 8, voices: {
    kick: 'x...', hat: '..x.', rim: '...x..x.', bass: '..xx', stab: '...x......x.....' } },
  'punk': { bpms: FAST, grid: 4, chordBeats: 4, voices: {
    kick: 'x.....x.x.x.....', snare: '....x...', hat: 'x...', bass: 'x.x.', stab: 'x.x.' } },
  'swing quartet': { bpms: [118, ...FAST], grid: 3, chordBeats: 4, voices: {
    ride: 'x..x.x', hat: '...x..', bass: 'x..', stab: '.....x......', lead: 'x.xx.xx.....' } },
  'brushes': { bpms: [92, 140, 178], grid: 3, chordBeats: 8, voices: {
    snare: 'o..x.o', hat: '...x..', bass: 'x..', lead: 'x....xx.x...' } },
  'blues shuffle': { bpms: [92, 118, 140], grid: 3, chordBeats: 4, voices: {
    kick: 'x....x', snare: '...x..', hat: 'x.x', bass: 'x.x', stab: '...x.....x.x' } },
  'jazz waltz': { bpms: [118, ...FAST], grid: 3, chordBeats: 6, voices: {
    ride: 'x..x.xx..', hat: '...x.....', bass: 'x.....x..', stab: '.....x...' } },
  'slow twelve': { bpms: [70, 92], grid: 3, chordBeats: 4, voices: {
    kick: 'x....xx.....', snare: '...x..', ride: 'xxx', bass: 'x....xx.....', arp: 'x' } },
  'bass and piano': { bpms: ALL, grid: 2, chordBeats: 4, voices: {
    bass: 'x.x.x.xx', stab: 'x..x..x.', lead: 'x...x.xx' } },
  'jungle': { bpms: [165, 178], grid: 4, chordBeats: 8, voices: {
    kick: 'x.....x...x.....', snare: '....x..o.o..x...', ride: 'x.x.', bass: 'x.....x.........' } },
  'dembow': { bpms: [92, 118], grid: 4, chordBeats: 4, voices: {
    kick: 'x...', snare: '...x..x.', hat: 'x.x.', bass: 'x..x..x.', stab: 'x...............' } },
  'trap': { bpms: [140, 165], isHalfTime: true, grid: 4, chordBeats: 4, voices: {
    kick: 'x.....x...x.....', snare: '........x.......', hat: 'x.x.x.x.x.x.x.xx', bass: 'x.....x...x.....' } },
  'ritual drums': { bpms: ALL, grid: 4, chordBeats: 4, voices: {
    tom: 'x...x.x.', kick: 'x.......', rim: '....x...', pad: 'x...............' } }
}

export function songsOf(rhythms: Record<string, Rhythm>, seed: number, kits: Song['kit'][]): Song[] {
  const progressions = Object.entries(PROGRESSIONS)
  return Object.entries(rhythms)
    .flatMap(([name, { bpms, isHalfTime, ...groove }]) => bpms.map((bpm) => ({ name, bpm, isHalfTime, groove })))
    .map(({ name, bpm, isHalfTime, groove }, index) => {
      const [mode, progression] = progressions[(index + seed) % progressions.length]
      return {
        name: `${name} ${bpm}`,
        groove,
        bpm,
        orBpm: isHalfTime ? [bpm / 2] : undefined,
        key: MUSICAL_KEYS[((index * 5) % 12) + (mode.startsWith('minor') ? 12 : 0)],
        progression,
        seed: seed + index,
        kit: kits[index % kits.length],
        sway: [0.005, 0.01, 0.015][(index + seed) % 3],
        drift: [0.002, 0.005, 0.008][(index >> 1) % 3],
        room: [0.05, 0.2, 0.3, 0][index % 4],
        hiss: [0.002, 0.015][(index >> 2) % 2],
        rate: index % 2 === 0 ? 12_000 : 11_025
      }
    })
}

export const OCTAVE_TRAINING = songsOf(TRAINING_RHYTHMS, 2000, [0, 1])
export const OCTAVE_EVALUATION = songsOf(EVALUATION_RHYTHMS, 7000, [2])
