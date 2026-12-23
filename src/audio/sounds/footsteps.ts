import { SoundGraph, between, chain, filterNode, gainNode, noiseSource, oscillator, strike } from './noise'
import type { FiniteOptions, RandomOptions, SoundHandle } from './types'

const WALK_INTERVAL = 0.3
const RUN_INTERVAL = 0.17
const RUN_FROM = 0.6 // fraction of the duration where the steps start to speed up
const ORBIT_SECONDS = 3.6
const STEP_LENGTH = 0.2
const MIN_SECONDS = 0.5

export interface Footstep {
  /** Seconds from the start. */
  at: number
  /** -1 is left, 1 is right. */
  pan: number
  /** 0 is in front of the listener, 1 is behind. */
  behind: number
  level: number
}

export interface Walk {
  /** Seconds between two steps at the start. */
  walkInterval?: number
  /** The same at the end. */
  runInterval?: number
  /** Seconds to go once around the listener. */
  orbitSeconds?: number
}

export interface FootstepOptions extends RandomOptions, FiniteOptions, Walk {
  seconds: number
}

export function footstepPlan(
  seconds: number,
  random: () => number,
  { walkInterval = WALK_INTERVAL, runInterval = RUN_INTERVAL, orbitSeconds = ORBIT_SECONDS }: Walk = {}
): Footstep[] {
  const total = Number.isFinite(seconds) ? Math.max(MIN_SECONDS, seconds) : MIN_SECONDS
  const direction = random() < 0.5 ? -1 : 1
  const steps: Footstep[] = []
  let angle = random() * Math.PI * 2
  let at = 0
  while (at + STEP_LENGTH <= total) {
    const progress = at / total
    const hurry = Math.max(0, (progress - RUN_FROM) / (1 - RUN_FROM))
    steps.push({
      at,
      pan: Math.sin(angle) * 0.95,
      behind: (1 - Math.cos(angle)) / 2,
      level: between(random, 0.7, 0.9) + hurry * 0.1
    })
    const interval = (walkInterval + (runInterval - walkInterval) * hurry) * between(random, 0.94, 1.06)
    angle += (direction * Math.PI * 2 * interval * (1 + hurry * 0.5)) / orbitSeconds
    at += interval
  }
  return steps
}

export function startFootsteps(
  ctx: BaseAudioContext,
  destination: AudioNode,
  { seconds, random = Math.random, onEnded, ...walk }: FootstepOptions
): SoundHandle {
  const graph = new SoundGraph(ctx, destination, 0.01)
  graph.endWithLastVoice(onEnded)
  const steps = footstepPlan(seconds, random, walk)
  let index = 0
  graph.schedule(graph.startTime + 0.02, (time) => {
    const current = steps[index]
    playStep(graph, time, current, random)
    index++
    return index < steps.length ? time + steps[index].at - current.at : null
  })
  return graph
}

function playStep(graph: SoundGraph, time: number, { pan, behind, level }: Footstep, random: () => number): void {
  const { ctx } = graph
  // The head and outer ear dull what comes from behind
  const ear = filterNode(ctx, 'lowpass', 6500 - behind * 5300)
  const distance = gainNode(ctx, level * (1 - behind * 0.35))
  const panner = ctx.createStereoPanner()
  panner.pan.value = pan
  chain(ear, distance, panner, graph.output)

  const heel = oscillator(ctx, 'sine', 130)
  heel.frequency.setValueAtTime(between(random, 120, 145), time)
  heel.frequency.exponentialRampToValueAtTime(62, time + 0.06)
  const heelGain = gainNode(ctx)
  strike(heelGain.gain, time, 0.5, 0.003, 0.1)
  chain(heel, heelGain, ear)

  const knock = noiseSource(ctx)
  const knockFilter = filterNode(ctx, 'bandpass', between(random, 650, 900), 1.4)
  const knockGain = gainNode(ctx)
  strike(knockGain.gain, time, 0.9, 0.002, 0.05)
  chain(knock, knockFilter, knockGain, ear)

  const sole = noiseSource(ctx)
  const soleFilter = filterNode(ctx, 'bandpass', between(random, 1900, 2800), 1)
  const soleGain = gainNode(ctx)
  strike(soleGain.gain, time + 0.055, 0.28, 0.01, 0.07)
  chain(sole, soleFilter, soleGain, ear)

  graph.play(
    [heel, knock, sole],
    [ear, distance, panner, heelGain, knockFilter, knockGain, soleFilter, soleGain],
    time,
    time + STEP_LENGTH
  )
}
