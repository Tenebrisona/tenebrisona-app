import {
  SoundGraph, between, chain, filterNode, formantBank, gainNode, noiseSource, oscillator, pick, softClipper, strike, swell
} from './noise'
import { startHeartbeat } from './heartbeat'
import type { FiniteOptions, RandomOptions, SoundHandle } from './types'

/** What the bouts of madness and the losses of Sanity add to the other sounds. Nothing here is both high and loud. */

const LEAD = 0.005

function finiteGraph(ctx: BaseAudioContext, destination: AudioNode, onEnded?: () => void): SoundGraph {
  const graph = new SoundGraph(ctx, destination, 0.003)
  graph.endWithLastVoice(onEnded)
  return graph
}

/** One note that is struck and rings. */
function ring(graph: SoundGraph, to: AudioNode, time: number, type: OscillatorType, pitch: number, level: number, decay: number, attack = 0.005): void {
  const note = oscillator(graph.ctx, type, pitch)
  const gain = gainNode(graph.ctx)
  strike(gain.gain, time, level, attack, decay)
  chain(note, gain, to)
  graph.play([note], [gain], time, time + attack + decay + 0.02)
}

/** A burst of filtered noise that falls from one frequency to another. */
function gust(graph: SoundGraph, to: AudioNode, time: number, [from, until]: readonly [number, number], level: number, length: number): void {
  const air = noiseSource(graph.ctx)
  const filter = filterNode(graph.ctx, 'lowpass', from)
  filter.frequency.setValueAtTime(from, time)
  filter.frequency.exponentialRampToValueAtTime(until, time + length)
  const gain = gainNode(graph.ctx)
  strike(gain.gain, time, level, 0.004, length)
  chain(air, filter, gain, to)
  graph.play([air], [filter, gain], time, time + length + 0.02)
}

/** Amnesia: a music box that forgets its tune. Each note is later, duller and further out of tune. */
export function playLostTune(ctx: BaseAudioContext, destination: AudioNode, { onEnded }: FiniteOptions = {}): SoundHandle {
  const graph = finiteGraph(ctx, destination, onEnded)
  const notes = [659.3, 523.3, 587.3, 440, 493.9, 392]
  let time = graph.startTime + 0.2
  notes.forEach((pitch, i) => {
    const flat = 2 ** (-(i * 14) / 1200)
    ring(graph, graph.output, time, 'sine', pitch * flat, 0.13 * 0.8 ** i, 1.6)
    ring(graph, graph.output, time, 'sine', pitch * flat * 2.76, 0.025 * 0.6 ** i, 0.4)
    time += 0.42 + i * 0.16
  })
  return graph
}

/** Violence: something growls between the beats, low in the throat. */
export function startGrowl(ctx: BaseAudioContext, destination: AudioNode, { random = Math.random }: RandomOptions = {}): SoundHandle {
  const graph = new SoundGraph(ctx, destination, 0.05)
  graph.schedule(graph.startTime + 0.25, (time) => {
    const length = between(random, 0.9, 1.7)
    const pitch = between(random, 52, 68)
    const throat = softClipper(ctx, 3)
    const mouth = filterNode(ctx, 'bandpass', 380, 1.1)
    const level = gainNode(ctx)
    mouth.frequency.setValueAtTime(260, time)
    mouth.frequency.linearRampToValueAtTime(between(random, 480, 700), time + length * 0.4)
    mouth.frequency.linearRampToValueAtTime(220, time + length)
    swell(level.gain, time, 0.3, length, 0.25, 0.45)
    const cords = oscillator(ctx, 'sawtooth', pitch)
    cords.frequency.setValueAtTime(pitch, time)
    cords.frequency.linearRampToValueAtTime(pitch * 1.25, time + length * 0.4)
    cords.frequency.linearRampToValueAtTime(pitch * 0.8, time + length)
    // Too fast to be a tremor and too slow to be a note: it is what makes a voice rough
    const rattle = oscillator(ctx, 'sine', between(random, 23, 31))
    const rattleDepth = gainNode(ctx, 0.5)
    const rough = gainNode(ctx, 0.5)
    rattle.connect(rattleDepth).connect(rough.gain)
    chain(cords, rough, throat, mouth, level, graph.output)
    graph.play([cords, rattle], [rattleDepth, rough, throat, mouth, level], time, time + length)
    return time + length + between(random, 0.8, 2.4)
  })
  return graph
}

/** Fainting: the knees, then the body, and the air that leaves it. */
export function playCollapse(ctx: BaseAudioContext, destination: AudioNode, { onEnded }: FiniteOptions = {}): SoundHandle {
  const graph = finiteGraph(ctx, destination, onEnded)
  const start = graph.startTime + LEAD
  const thud = (time: number, pitch: number, level: number) => {
    const body = oscillator(ctx, 'sine', pitch)
    body.frequency.setValueAtTime(pitch, time)
    body.frequency.exponentialRampToValueAtTime(38, time + 0.18)
    const gain = gainNode(ctx)
    strike(gain.gain, time, level, 0.004, 0.55)
    chain(body, gain, graph.output)
    graph.play([body], [gain], time, time + 0.6)
    gust(graph, graph.output, time, [700, 120], level * 0.7, 0.3)
  }
  thud(start, 95, 0.4)
  thud(start + 0.34, 120, 0.5)
  gust(graph, graph.output, start + 0.75, [1400, 180], 0.16, 2.2)
  return graph
}

/** Phobia: strings that lurch upwards at what is there. The filter keeps them out of the shrill range. */
export function playScare(ctx: BaseAudioContext, destination: AudioNode, { onEnded }: FiniteOptions = {}): SoundHandle {
  const graph = finiteGraph(ctx, destination, onEnded)
  const start = graph.startTime + LEAD
  const wood = filterNode(ctx, 'lowpass', 2200, 0.8)
  wood.connect(graph.output)
  graph.keep(wood)
  ;[0, 0.27, 0.54].forEach((at, i) => {
    const time = start + at
    const level = gainNode(ctx)
    strike(level.gain, time, 0.1 + i * 0.02, 0.012, i === 2 ? 1.5 : 0.24)
    level.connect(wood)
    const strings = [415.3, 440, 622.3, 659.3].map((pitch) => {
      const string = oscillator(ctx, 'sawtooth', pitch)
      string.frequency.setValueAtTime(pitch * 0.84, time)
      string.frequency.exponentialRampToValueAtTime(pitch * (1 + i * 0.06), time + 0.09)
      string.connect(level)
      return string
    })
    graph.play(strings, [level], time, time + (i === 2 ? 1.55 : 0.27))
  })
  return graph
}

/** Fleeing: feet that never slow down, from one side to the other. */
export function startRunning(ctx: BaseAudioContext, destination: AudioNode, { random = Math.random }: RandomOptions = {}): SoundHandle {
  const graph = new SoundGraph(ctx, destination, 0.05)
  let side = 0.35
  graph.schedule(graph.startTime + 0.1, (time) => {
    const panner = ctx.createStereoPanner()
    panner.pan.value = side
    side = -side
    const level = between(random, 0.18, 0.26)
    const sole = oscillator(ctx, 'sine', 110)
    sole.frequency.setValueAtTime(110, time)
    sole.frequency.exponentialRampToValueAtTime(55, time + 0.07)
    const soleGain = gainNode(ctx)
    strike(soleGain.gain, time, level, 0.003, 0.11)
    const gravel = noiseSource(ctx)
    const gravelFilter = filterNode(ctx, 'bandpass', between(random, 900, 1700), 0.9)
    const gravelGain = gainNode(ctx)
    strike(gravelGain.gain, time + 0.01, level * 0.9, 0.008, 0.09)
    chain(sole, soleGain, panner, graph.output)
    chain(gravel, gravelFilter, gravelGain, panner)
    graph.play([sole, gravel], [soleGain, gravelFilter, gravelGain, panner], time, time + 0.13)
    // Now and then a stumble
    return time + between(random, 0.17, 0.2) + (random() < 0.08 ? 0.12 : 0)
  })
  return graph
}

/** Hysteria: fits of laughter that run out of breath. */
export function startLaughter(ctx: BaseAudioContext, destination: AudioNode, { random = Math.random }: RandomOptions = {}): SoundHandle {
  const graph = new SoundGraph(ctx, destination, 0.05)
  graph.schedule(graph.startTime + 0.9, (time) => {
    const count = Math.floor(between(random, 5, 10))
    const pitch = between(random, 260, 400)
    const vowel = pick(random, ['a', 'e'] as const)
    const side = between(random, -0.6, 0.6)
    let at = time
    for (let i = 0; i < count; i++) {
      const length = between(random, 0.09, 0.13)
      const fall = 1 - i / (count * 2.5)
      const mouth = formantBank(ctx, { q: 6, levels: [1.2, 0.8, 0.3] })
      mouth.shape(vowel, at, 0)
      swell(mouth.output.gain, at, 0.75 * fall, length, 0.2, 0.5)
      const voice = oscillator(ctx, 'sawtooth', pitch)
      voice.frequency.setValueAtTime(pitch * fall * 1.15, at)
      voice.frequency.exponentialRampToValueAtTime(pitch * fall * 0.9, at + length)
      const voiced = gainNode(ctx, 0.4)
      const air = noiseSource(ctx)
      const breath = gainNode(ctx, 0.5)
      const panner = ctx.createStereoPanner()
      panner.pan.value = side
      chain(voice, voiced, mouth.input)
      chain(air, breath, mouth.input)
      chain(mouth.output, panner, graph.output)
      graph.play([voice, air], [...mouth.nodes, voiced, breath, panner], at, at + length)
      at += length + between(random, 0.05, 0.09) + i * 0.006
    }
    return at + between(random, 1.2, 3)
  })
  return graph
}

/** Mania: a figure that climbs, faster and faster, and starts again before it arrives. */
export function startSpiral(ctx: BaseAudioContext, destination: AudioNode, { bpm }: { bpm: number }): SoundHandle {
  const graph = new SoundGraph(ctx, destination, 0.05)
  const box = filterNode(ctx, 'lowpass', 1800)
  box.connect(graph.output)
  graph.keep(box)
  const steps = [0, 1, 3, 4, 6, 7, 9, 10, 12, 13, 15, 16]
  let index = 0
  graph.schedule(graph.startTime + 0.05, (time) => {
    const step = index % steps.length
    index++
    ring(graph, box, time, 'triangle', 196 * 2 ** (steps[step] / 12), 0.13, 0.16)
    return time + (30 / bpm) * (1.2 - (step / steps.length) * 0.75)
  })
  return graph
}

/** A small loss of Sanity: something passes behind, and one string goes flat. */
export function playShiver(ctx: BaseAudioContext, destination: AudioNode, { onEnded }: FiniteOptions = {}): SoundHandle {
  const graph = finiteGraph(ctx, destination, onEnded)
  const start = graph.startTime + LEAD
  const level = gainNode(ctx)
  swell(level.gain, start, 0.12, 1.7, 0.2, 0.7)
  level.connect(graph.output)
  const pair = [220, 233.1].map((pitch, i) => {
    const string = oscillator(ctx, 'triangle', pitch)
    string.detune.setValueAtTime(0, start + 0.3)
    string.detune.linearRampToValueAtTime(i === 0 ? -60 : -110, start + 1.7)
    string.connect(level)
    return string
  })
  graph.play(pair, [level], start, start + 1.7)

  const breath = noiseSource(ctx)
  const throat = filterNode(ctx, 'bandpass', 500, 1.6)
  throat.frequency.setValueAtTime(420, start)
  throat.frequency.exponentialRampToValueAtTime(1300, start + 0.45)
  throat.frequency.exponentialRampToValueAtTime(350, start + 1.4)
  const breathLevel = gainNode(ctx)
  swell(breathLevel.gain, start, 0.2, 1.4, 0.3, 0.6)
  chain(breath, throat, breathLevel, graph.output)
  graph.play([breath], [throat, breathLevel], start, start + 1.4)
  return graph
}

/** A trauma: the floor gives way, and what is left keeps ringing out of tune. */
export function playTrauma(ctx: BaseAudioContext, destination: AudioNode, { onEnded }: FiniteOptions = {}): SoundHandle {
  const graph = finiteGraph(ctx, destination, onEnded)
  const start = graph.startTime + LEAD
  const crush = softClipper(ctx, 1.8)
  const level = gainNode(ctx, 0.6)
  chain(crush, level, graph.output)
  graph.keep(crush, level)

  const floor = oscillator(ctx, 'sine', 110)
  floor.frequency.setValueAtTime(110, start)
  floor.frequency.exponentialRampToValueAtTime(29, start + 1.1)
  const floorGain = gainNode(ctx)
  strike(floorGain.gain, start, 0.7, 0.004, 3.4)
  chain(floor, floorGain, crush)
  graph.play([floor], [floorGain], start, start + 3.5)
  gust(graph, crush, start, [3200, 140], 0.6, 0.9)

  // Low brass a semitone apart, sinking
  const horns = filterNode(ctx, 'lowpass', 1400, 1.2)
  horns.frequency.setValueAtTime(1400, start)
  horns.frequency.exponentialRampToValueAtTime(260, start + 3)
  const hornLevel = gainNode(ctx)
  strike(hornLevel.gain, start, 0.11, 0.03, 3.6)
  chain(horns, hornLevel, crush)
  const pitches = [73.4, 77.8, 110, 116.5, 155.6].map((pitch) => {
    const horn = oscillator(ctx, 'sawtooth', pitch)
    horn.detune.setValueAtTime(0, start)
    horn.detune.linearRampToValueAtTime(-130, start + 3.6)
    horn.connect(horns)
    return horn
  })
  graph.play(pitches, [horns, hornLevel], start, start + 3.65)
  // The ears take longer than the room
  ring(graph, graph.output, start + 0.15, 'sine', 932, 0.035, 3.6, 0.4)
  ring(graph, graph.output, start + 0.15, 'sine', 938, 0.03, 3.6, 0.4)
  return graph
}

/** Nobody knows yet what the horror did: a slow heart under strings that never resolve. It may last for minutes. */
export function startSuspense(ctx: BaseAudioContext, destination: AudioNode, { bpm }: { bpm: number }): SoundHandle {
  const graph = new SoundGraph(ctx, destination, 1.2)
  const strings = filterNode(ctx, 'lowpass', 700)
  strings.connect(graph.output)
  graph.keep(strings)
  graph.modulate(strings.frequency, 1 / 11, 220)
  // The pairs beat slowly, and the periods have no short common multiple
  for (const [pitch, amount, period] of [[146.8, 0.05, 13], [147.3, 0.045, 17], [207.7, 0.035, 19], [208.6, 0.03, 23], [293.7, 0.016, 29]]) {
    const string = oscillator(ctx, 'sawtooth', pitch)
    const gain = gainNode(ctx, amount)
    chain(string, gain, strings)
    graph.play([string], [gain], graph.startTime)
    graph.modulate(gain.gain, 1 / period, amount * 0.6)
  }
  const chest = gainNode(ctx, 0.4)
  chest.connect(destination)
  const heart = startHeartbeat(ctx, chest, { bpm })
  return {
    stop(fadeSeconds) {
      graph.stop(fadeSeconds)
      heart.stop(fadeSeconds)
      // Late on purpose: the heart is still in its fade
      setTimeout(() => chest.disconnect(), (fadeSeconds ?? 0.4) * 1000 + 500)
    }
  }
}
