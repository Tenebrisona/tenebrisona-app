import type { AssetType, SceneStep, SceneStepKind } from '../shared/types/investigation.types'

/** Effects are handed to the sound this early, in seconds, with the exact time to start. */
export const EFFECT_LEAD = 0.1

/** Where a scene is. `next` is the first step not taken yet. */
export interface SceneRun {
  steps: SceneStep[]
  /** When each step happens, in seconds from the start of the scene. */
  times: number[]
  next: number
  status: 'running' | 'done' | 'canceled'
}

export function startRun(steps: SceneStep[]): SceneRun {
  let total = 0
  const times = steps.map(({ delay_ms }) => (total += delay_ms) / 1000)
  return { steps, times, next: 0, status: steps.length > 0 ? 'running' : 'done' }
}

const readyAt = ({ steps, times }: SceneRun, index: number) =>
  times[index] - (steps[index].kind === 'effect' ? EFFECT_LEAD : 0)

/** Takes, in order, every step that is due. A step never passes the one before it. */
export function advanceRun(run: SceneRun, elapsed: number): { run: SceneRun; due: number[] } {
  if (run.status !== 'running') return { run, due: [] }
  const due: number[] = []
  let next = run.next
  while (next < run.steps.length && elapsed >= readyAt(run, next)) due.push(next++)
  if (due.length === 0) return { run, due }
  return { run: { ...run, next, status: next === run.steps.length ? 'done' : 'running' }, due }
}

/** Seconds until the next step is due, or null when there is none left to take. */
export function timeToNext(run: SceneRun, elapsed: number): number | null {
  return run.status === 'running' ? Math.max(readyAt(run, run.next) - elapsed, 0) : null
}

export function cancelRun(run: SceneRun): SceneRun {
  return run.status === 'running' ? { ...run, status: 'canceled' } : run
}

/** An asset may change type after the scene is written, and then the step makes no sense. */
export function stepAccepts(kind: SceneStepKind, type: AssetType): boolean {
  const isLoop = type === 'music' || type === 'ambience'
  return kind === 'effect' ? !isLoop : isLoop
}
