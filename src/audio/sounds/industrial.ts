import { SoundGraph, between, chain, filterNode, gainNode, noiseSource, oscillator, strike } from './noise'
import { clampBpm } from './heartbeat'
import type { RandomOptions, SoundHandle } from './types'

const BEATS_PER_CYCLE = 4
const RING = 1.7
const PARTIALS: readonly [number, number][] = [
  [1, 0.34],
  [1.48, 0.2],
  [2.09, 0.16],
  [2.76, 0.13],
  [4.13, 0.09],
  [5.41, 0.06]
]

export interface IndustrialHit {
  /** Seconds from the start of the cycle. */
  at: number
  level: number
  pitch: number
}

export interface IndustrialOptions extends RandomOptions {
  bpm: number
  /** Linear gain. */
  level?: number
}

/** One heavy hit per cycle and, now and then, a weaker answer off the beat. */
export function industrialCycle(bpm: number, random: () => number): { hits: IndustrialHit[]; length: number } {
  const beat = 60 / clampBpm(bpm)
  const hits = [{ at: 0, level: between(random, 0.75, 1), pitch: between(random, 58, 64) }]
  if (random() < 0.4) {
    hits.push({ at: beat * 2.5, level: between(random, 0.3, 0.5), pitch: between(random, 70, 79) })
  }
  return { hits, length: beat * BEATS_PER_CYCLE }
}

export function startIndustrialPulse(
  ctx: BaseAudioContext,
  destination: AudioNode,
  { bpm, level = 1, random = Math.random }: IndustrialOptions
): SoundHandle {
  const graph = new SoundGraph(ctx, destination, 0.02)
  const wall = filterNode(ctx, 'lowpass', 420, 0.8)
  wall.connect(graph.output)
  graph.keep(wall)
  graph.schedule(graph.startTime + 0.03, (time) => {
    const { hits, length } = industrialCycle(bpm, random)
    for (const hit of hits) clang(graph, wall, time + hit.at, { ...hit, level: hit.level * level })
    return time + length
  })
  return graph
}

function clang(graph: SoundGraph, wall: AudioNode, time: number, { level, pitch }: IndustrialHit): void {
  const { ctx } = graph
  const mix = gainNode(ctx, level * 0.8)
  mix.connect(wall)
  const sources: AudioScheduledSourceNode[] = []
  const nodes: AudioNode[] = [mix]
  PARTIALS.forEach(([ratio, amount], i) => {
    const partial = oscillator(ctx, i < 2 ? 'sine' : 'triangle', pitch * ratio)
    const gain = gainNode(ctx)
    strike(gain.gain, time, amount, 0.005, RING / (1 + i * 0.35))
    chain(partial, gain, mix)
    sources.push(partial)
    nodes.push(gain)
  })
  const slam = noiseSource(ctx)
  const slamFilter = filterNode(ctx, 'bandpass', 260, 0.9)
  const slamGain = gainNode(ctx)
  strike(slamGain.gain, time, 1, 0.003, 0.14)
  chain(slam, slamFilter, slamGain, mix)
  graph.play([...sources, slam], [...nodes, slamFilter, slamGain], time, time + RING + 0.02)
}
