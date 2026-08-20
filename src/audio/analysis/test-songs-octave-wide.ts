/**
 * A wider bank for the choice between a tempo, its half and its double, by kind of
 * music. The rhythms and the split were written before the analysis answered any of
 * them. The two sets share no rhythm or seed: adjust with WIDE_TUNING only.
 */

import { songsOf } from './test-songs-octave'
import type { Rhythm } from './test-songs-octave'
import type { Song } from './test-songs'

/** `ordinary drums` is there so that halving everything does not look like an improvement. */
export type Kind = 'slow drums' | 'funk' | 'fast swing' | 'waltz without drums' | 'no percussion' | 'ordinary drums'
type Bank = Record<Kind, Record<string, Rhythm>>

const TUNING_RHYTHMS: Bank = {
  'slow drums': {
    'boom bap': { bpms: [66, 73, 80], grid: 4, chordBeats: 4, voices: {
      kick: 'x..x....x.x.....', snare: '....x...', hat: 'x.x.', bass: 'x..x....x.......', pad: 'x...............' } },
    'doom': { bpms: [65, 71], grid: 4, chordBeats: 4, voices: {
      kick: 'x.....x...x.....', snare: '....x...', ride: 'x...', bass: 'x.......x.......', stab: 'x.......x.......' } },
    'soul ballad': { bpms: [69, 77], grid: 4, chordBeats: 4, voices: {
      kick: 'x.......x..x....', snare: '....x...', hat: 'xoxo', bass: 'x......xx.....x.', stab: 'x.......x.......' } },
    'gospel in twelve': { bpms: [65, 74], grid: 3, chordBeats: 4, voices: {
      kick: 'x.....x.x...', snare: '...x..', hat: 'xoo', bass: 'x....xx.....', stab: 'x.....x.....' } },
    'trip hop': { bpms: [70, 79], grid: 4, chordBeats: 8, voices: {
      kick: 'x.........x..x..', snare: '....x..o....x...', hat: 'x.xxx.x.', bass: 'x...............', arp: '..x...x.......x.' } }
  },
  'funk': {
    'tight funk': { bpms: [86, 93, 100], grid: 4, chordBeats: 4, voices: {
      kick: 'x.x.......x..x..', snare: '....x..o.o..x..o', hat: 'xoxo', bass: 'x.xx..x...x..x.x', stab: '....x..x....x...' } },
    'street beat': { bpms: [88, 97], grid: 4, chordBeats: 8, voices: {
      kick: 'x.....x..xx.....', snare: '.o..x..o.o..x...', hat: 'x.x.', bass: 'x.....x..xx...x.' } },
    'clavinet funk': { bpms: [85, 95], grid: 4, chordBeats: 4, voices: {
      kick: 'x.......x.x..x..', snare: '....x.......x..o', hat: 'x.o.', bass: 'x..xx.....x.x...', arp: 'x.xx.xx.x.xx.x.x' } },
    'ride funk': { bpms: [90, 99], grid: 4, chordBeats: 4, voices: {
      kick: 'x..x......x...x.', snare: '....x..o.o.ox...', ride: 'x.x.', bass: 'x..x......x..xx.', stab: '..x.......x.....' } }
  },
  'fast swing': {
    'bebop trio': { bpms: [184, 208, 236], grid: 3, chordBeats: 4, voices: {
      ride: 'x..x.x', hat: '...x..', bass: 'x..', lead: 'x.xx.xx..x.x' } },
    'big band': { bpms: [192, 220], grid: 3, chordBeats: 8, voices: {
      ride: 'x..x.o', kick: 'o..', hat: '...x..', bass: 'x..', stab: 'x.......x...........x...' } },
    'hard bop': { bpms: [200, 248], grid: 3, chordBeats: 4, voices: {
      ride: 'x..x.xx..x..', hat: '...x..', snare: '..o........o', bass: 'x..', stab: '.....x.....x' } },
    'gypsy jazz': { bpms: [190, 228], grid: 3, chordBeats: 4, voices: {
      stab: 'o..x..', bass: 'x.....', lead: 'x.xx.xx.xx..' } }
  },
  'waltz without drums': {
    'parlour waltz': { bpms: [88, 126, 168], grid: 2, chordBeats: 3, voices: {
      bass: 'x.....', stab: '..x.x.', lead: 'x.......x.xx' } },
    'lullaby': { bpms: [72, 96], grid: 2, chordBeats: 3, voices: {
      bass: 'x.....', arp: 'x.x.x.', pad: 'x.....', lead: 'x.....x...x.' } },
    'viennese waltz': { bpms: [156, 180], grid: 2, chordBeats: 6, voices: {
      bass: 'x.....', stab: '..x.x.', lead: 'x.xxxxx.....', pad: 'x...........' } },
    'music box waltz': { bpms: [104, 138], grid: 2, chordBeats: 3, voices: {
      bass: 'x.....', arp: 'x', lead: 'x...x.x.....' } }
  },
  'no percussion': {
    'string ostinato': { bpms: [80, 112, 144], grid: 2, chordBeats: 4, voices: {
      stab: 'xo', bass: 'x...x...', lead: 'x...x.x.' } },
    'chorale': { bpms: [56, 66], grid: 2, chordBeats: 4, voices: {
      stab: 'x.', bass: 'x.', pad: 'x.......', lead: 'x.x.x.xx' } },
    'piano arpeggio': { bpms: [63, 85], grid: 4, chordBeats: 4, voices: {
      arp: 'x', bass: 'x.......', lead: 'x.......x...x...' } },
    'ambient pulse': { bpms: [94, 120], grid: 2, chordBeats: 8, voices: {
      arp: 'x.', bass: 'x.......', pad: 'x...............', lead: 'x.......x.....x.' } },
    'brass fanfare': { bpms: [106, 134], grid: 3, chordBeats: 4, voices: {
      stab: 'x..xxxx..x..', bass: 'x.....x.....', lead: 'x........x..' } }
  },
  'ordinary drums': {
    'arena rock': { bpms: [111, 137, 153], grid: 4, chordBeats: 4, voices: {
      kick: 'x.......x.....x.', snare: '....x...', hat: 'x.x.', bass: 'x.x.', stab: 'x...............' } },
    'drum and bass': { bpms: [170, 177], grid: 4, chordBeats: 8, voices: {
      kick: 'x.........x.....', snare: '....x.......x..o', hat: 'x.xx', bass: 'x.....x.........', pad: 'x...............' } },
    'four on the floor': { bpms: [123, 139], grid: 4, chordBeats: 8, voices: {
      kick: 'x...', snare: '....x...', hat: '..x.', bass: 'x.xx.xx.', stab: '......x...x.....' } },
    'medium swing': { bpms: [107, 131, 157], grid: 3, chordBeats: 4, voices: {
      ride: 'x..x.o', hat: '...x..', kick: 'o..', bass: 'x..', lead: 'x..x.x.x....' } },
    'surf rock': { bpms: [147, 164], grid: 4, chordBeats: 4, voices: {
      kick: 'x.......x.......', snare: '....x.x.....x...', ride: 'x.x.', bass: 'x.x.', stab: 'x.....x.........' } }
  }
}

const HELD_OUT_RHYTHMS: Bank = {
  'slow drums': {
    'dusty beat': { bpms: [67, 75], grid: 4, chordBeats: 8, voices: {
      kick: 'x......xx.......', snare: '....x.......x..o', hat: 'x.x.x.xx', bass: 'x......x........', stab: '........x.......' } },
    'power ballad': { bpms: [68, 78], grid: 4, chordBeats: 4, voices: {
      kick: 'x.......x.x...x.', snare: '....x...', hat: 'x.x.', bass: 'x.......x.......', stab: 'x.......x.......', lead: 'x...x...x.....x.' } },
    'funeral metal': { bpms: [64, 72], grid: 4, chordBeats: 4, voices: {
      kick: 'x.x.x...x.......', snare: '....x...', ride: 'x.x.', bass: 'x.x.x...x.......', pad: 'x...............' } },
    'slow jam': { bpms: [70, 76, 81], grid: 4, chordBeats: 4, voices: {
      kick: 'x..x.....x......', snare: '....x...', rim: '..........x..x..', hat: 'x.xx', bass: 'x..x.....x....x.' } },
    'soul in six': { bpms: [63, 74], grid: 3, chordBeats: 4, voices: {
      kick: 'x....x......', snare: '...x..', hat: 'x', bass: 'x.....x....x', arp: 'x.x' } }
  },
  'funk': {
    'second line': { bpms: [89, 96], grid: 4, chordBeats: 4, voices: {
      kick: 'x...x...x...x..x', snare: 'o.oxo.ox.oox.xo.', bass: 'x.....x.x.......' } },
    'slap funk': { bpms: [87, 94, 101], grid: 4, chordBeats: 4, voices: {
      kick: 'x.......x.xx....', snare: '....x..o.o..x.o.', hat: 'xoxo', bass: 'x..x.x..x.xx..x.' } },
    'dance funk': { bpms: [91, 98], grid: 4, chordBeats: 4, voices: {
      kick: 'x...', snare: '....x...', hat: 'xoxo', bass: 'x.x..xx.x..x.xx.', stab: '..x..x....x..x..' } },
    'drummer break': { bpms: [84, 102], grid: 4, chordBeats: 8, voices: {
      kick: 'x.x...x...x..x..', snare: '....x..o.o.ox..o', hat: 'x.x.', bass: 'x.x.......x.....' } }
  },
  'fast swing': {
    'fast quartet': { bpms: [182, 212, 240], grid: 3, chordBeats: 4, voices: {
      ride: 'x..x.xx..x.o', hat: '...x..', bass: 'x..', stab: '..x.....x...', lead: 'xx.x.xx..x..' } },
    'fast brushes': { bpms: [196, 224], grid: 3, chordBeats: 8, voices: {
      snare: 'x..o.o', hat: '...x..', bass: 'x..', stab: '.....x......x...........' } },
    'riff tune': { bpms: [188, 256], grid: 3, chordBeats: 4, voices: {
      ride: 'x..x.o', kick: 'o..', hat: '...x..', bass: 'x..', lead: 'x..x.xx.....' } },
    'swing without drums': { bpms: [186, 202], grid: 3, chordBeats: 4, voices: {
      bass: 'x..', stab: '...x..', lead: 'x.x..xx.....' } }
  },
  'waltz without drums': {
    'salon waltz': { bpms: [92, 132, 172], grid: 2, chordBeats: 3, voices: {
      bass: 'x.....', stab: '..x.x.', lead: 'x.x.x.x...xx' } },
    'cradle song': { bpms: [76, 100], grid: 2, chordBeats: 3, voices: {
      bass: 'x.....', arp: '.xxxxx', pad: 'x.....' } },
    'concert waltz': { bpms: [160, 186], grid: 2, chordBeats: 6, voices: {
      bass: 'x.....', stab: '..x.x...x...', lead: 'x.....x...x.', pad: 'x...........' } },
    'harp waltz': { bpms: [109, 143], grid: 2, chordBeats: 3, voices: {
      bass: 'x.....', arp: 'x', pad: 'x.....', lead: 'x.....x.x.x.' } }
  },
  'no percussion': {
    'marching strings': { bpms: [83, 116, 148], grid: 2, chordBeats: 4, voices: {
      stab: 'x.xx', bass: 'x.', lead: 'x.....xx' } },
    'hymn': { bpms: [58, 69], grid: 2, chordBeats: 4, voices: {
      stab: 'x.', bass: 'x.x.x...', lead: 'x.xxx.x.' } },
    'nocturne': { bpms: [61, 82], grid: 3, chordBeats: 4, voices: {
      arp: 'x', bass: 'x.....', lead: 'x.....x..x..' } },
    'drifting bells': { bpms: [97, 124], grid: 2, chordBeats: 8, voices: {
      arp: 'x...x.x.', bass: 'x...............', pad: 'x...............' } },
    'suspense': { bpms: [102, 128], grid: 2, chordBeats: 8, voices: {
      bass: 'x.', stab: '......x.', pad: 'x...............' } }
  },
  'ordinary drums': {
    'indie rock': { bpms: [115, 141, 155], grid: 4, chordBeats: 4, voices: {
      kick: 'x...x...x...x.x.', snare: '....x...', hat: 'x.x.', bass: 'x.x.', stab: 'x.........x.....' } },
    'liquid breaks': { bpms: [168, 175], grid: 4, chordBeats: 8, voices: {
      kick: 'x.x.......x..x..', snare: '....x...', ride: 'x.x.', bass: 'x.........x.....', pad: 'x...............' } },
    'trance': { bpms: [130, 142], grid: 4, chordBeats: 8, voices: {
      kick: 'x...', snare: '....x...', hat: '..x.', bass: '.xxx', arp: 'x.xx.xx.' } },
    'walking swing': { bpms: [113, 135, 151], grid: 3, chordBeats: 4, voices: {
      ride: 'x..x.x', hat: '...x..', kick: 'o..', bass: 'x..', stab: '..x......x..', lead: 'x....x...x..' } },
    'rockabilly': { bpms: [149, 162], grid: 2, chordBeats: 4, voices: {
      kick: 'x...', snare: '..x...xx', bass: 'x.', stab: '..x.' } }
  }
}

function byKind(bank: Bank, seed: number, kits: Song['kit'][]): { kind: Kind; songs: Song[] }[] {
  return Object.entries(bank).map(([kind, rhythms], index) => ({
    kind: kind as Kind,
    songs: songsOf(rhythms, seed + index * 100, kits)
  }))
}

export const WIDE_TUNING = byKind(TUNING_RHYTHMS, 12_000, [0, 1, 2])
/** Only measures finished candidates: every look at the answers spends some of its worth. */
export const WIDE_HELD_OUT = byKind(HELD_OUT_RHYTHMS, 17_000, [2, 0, 1])
