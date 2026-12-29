import type { AssetType, SceneStep, SceneStepKind } from '../shared/types/investigation.types'

/** Effects are handed to the sound this early, in seconds, with the exact time to start. */
export const EFFECT_LEAD = 0.1

/** Where a scene is. `next` is the first step not taken yet. */
export interface SceneRun {
  steps: SceneStep[]
  /** When each step happens, in seconds from the start of the scene. After a cue that still waits, never. */
  times: number[]
  next: number
  /** `waiting` is on the cue in `next`, until the GO. */
  status: 'running' | 'waiting' | 'done' | 'canceled'
}

/** The times of the steps from `first` on, which follow `from`, up to the first cue. */
function timesFrom(steps: readonly SceneStep[], first: number, from: number): number[] {
  // In milliseconds, for the sum to be exact
  let total = 0
  let isKnown = true
  return steps.slice(first).map(({ kind, delay_ms }) => {
    if (!isKnown) return Infinity
    isKnown = kind !== 'cue'
    return from + (total += delay_ms) / 1000
  })
}

export function startRun(steps: SceneStep[]): SceneRun {
  return { steps, times: timesFrom(steps, 0, 0), next: 0, status: steps.length > 0 ? 'running' : 'done' }
}

const readyAt = ({ steps, times }: SceneRun, index: number) =>
  times[index] - (steps[index].kind === 'effect' ? EFFECT_LEAD : 0)

/** Takes, in order, every step that is due, and stops at a cue. A step never passes the one before it. */
export function advanceRun(run: SceneRun, elapsed: number): { run: SceneRun; due: number[] } {
  if (run.status !== 'running') return { run, due: [] }
  const { steps } = run
  const due: number[] = []
  let next = run.next
  while (next < steps.length && steps[next].kind !== 'cue' && elapsed >= readyAt(run, next)) due.push(next++)
  const isWaiting = next < steps.length && steps[next].kind === 'cue' && elapsed >= readyAt(run, next)
  if (due.length === 0 && !isWaiting) return { run, due }
  return { run: { ...run, next, status: next === steps.length ? 'done' : isWaiting ? 'waiting' : 'running' }, due }
}

/** The GO: the steps after the cue count from now. Without a cue that waits, nothing changes. */
export function goRun(run: SceneRun, elapsed: number): SceneRun {
  if (run.status !== 'waiting') return run
  const next = run.next + 1
  const times = [...run.times.slice(0, next), ...timesFrom(run.steps, next, elapsed)]
  return { ...run, times, next, status: next === run.steps.length ? 'done' : 'running' }
}

/** Seconds until the next step is due, or null when there is none left to take, or a cue waits. */
export function timeToNext(run: SceneRun, elapsed: number): number | null {
  return run.status === 'running' ? Math.max(readyAt(run, run.next) - elapsed, 0) : null
}

export const isOver = ({ status }: SceneRun): boolean => status === 'done' || status === 'canceled'

export function cancelRun(run: SceneRun): SceneRun {
  return isOver(run) ? run : { ...run, status: 'canceled' }
}

export const hasCue = (steps: readonly SceneStep[]): boolean => steps.some(({ kind }) => kind === 'cue')

/** An asset may change type after the scene is written, and then the step makes no sense. */
export function stepAccepts(kind: SceneStepKind, type: AssetType): boolean {
  const isLoop = type === 'music' || type === 'ambience'
  return kind === 'effect' ? !isLoop : isLoop
}
