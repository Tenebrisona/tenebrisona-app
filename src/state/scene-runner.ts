import { advanceRun, cancelRun, goRun, isOver, startRun, timeToNext } from './scene-rules'
import type { SceneRun } from './scene-rules'
import type { SceneStep, SequentialScene } from '../shared/types/investigation.types'

export interface RunningScene {
  scene: SequentialScene
  run: SceneRun
}

export interface StepTiming {
  /** When the step happens, in the clock of `now`. */
  at: number
  /** Aborted when the scene is canceled. */
  signal: AbortSignal
}

interface SceneRunnerOptions {
  /** Clock of the sound, in seconds. */
  now: () => number
  /** Resolves when the clock is running. */
  prepare: (scene: SequentialScene) => Promise<void>
  perform: (step: SceneStep, timing: StepTiming, scene: SequentialScene) => void
  /** Null when no scene is running. */
  onChange: (running: RunningScene | null) => void
  onStart: (scene: SequentialScene) => void
  onCancel: (running: RunningScene) => void
}

/** Runs one scene at a time. The timer only wakes it up: the clock of the sound says what is due. */
export function createSceneRunner({ now, prepare, perform, onChange, onStart, onCancel }: SceneRunnerOptions) {
  let running: RunningScene | null = null
  let abort = new AbortController()
  let timer: ReturnType<typeof setTimeout> | undefined
  /** Of the scene that is running, once its clock is. */
  let answer: (() => void) | null = null

  const cancel = () => {
    if (!running) return
    const canceled = { ...running, run: cancelRun(running.run) }
    running = null
    answer = null
    clearTimeout(timer)
    abort.abort()
    onChange(null)
    onCancel(canceled)
  }

  const start = async (scene: SequentialScene) => {
    cancel()
    const firstRun = startRun(scene.steps)
    if (firstRun.status !== 'running') return
    abort = new AbortController()
    const { signal } = abort
    running = { scene, run: firstRun }
    onChange(running)
    onStart(scene)
    try {
      await prepare(scene)
    } catch (error) {
      if (!signal.aborted) cancel()
      throw error
    }
    if (signal.aborted) return
    const startedAt = now()

    const show = (run: SceneRun) => {
      running = isOver(run) ? null : { scene, run }
      if (!running) answer = null
      onChange(running)
    }
    const tick = () => {
      if (!running || signal.aborted) return
      const { run, due } = advanceRun(running.run, now() - startedAt)
      if (run !== running.run) show(run)
      for (const index of due) {
        perform(run.steps[index], { at: startedAt + run.times[index], signal }, scene)
        // A step may have led to a cancel
        if (signal.aborted) return
      }
      const wait = timeToNext(run, now() - startedAt)
      if (wait !== null) timer = setTimeout(tick, wait * 1000)
    }
    answer = () => {
      if (running?.run.status !== 'waiting') return
      show(goRun(running.run, now() - startedAt))
      tick()
    }
    tick()
  }

  /** The GO of the Keeper. It only counts while a cue waits: an early one must not skip what is to come. */
  const go = () => answer?.()

  return { start, cancel, go }
}
