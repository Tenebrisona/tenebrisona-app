import { app } from 'electron'

type QuitTask = () => Promise<unknown> | null
const tasks: { run: QuitTask; limitMs: number }[] = []

/**
 * What has to end before the app does, up to a limit. All of them run at the same time, or the first to end would
 * cut the others. A task that answers null has nothing to do. Not in `before-quit`: the Keeper may still give up on
 * closing there, when something is not saved.
 */
export function finishBeforeQuit(run: QuitTask, limitMs: number): void {
  tasks.push({ run, limitMs })
  if (tasks.length > 1) return
  let hasRun = false
  app.on('will-quit', (event) => {
    if (hasRun) return
    hasRun = true
    const running = tasks.flatMap(({ run, limitMs }) => {
      const task = run()
      return task ? [Promise.race([task.catch(() => {}), new Promise((resolve) => setTimeout(resolve, limitMs))])] : []
    })
    if (running.length === 0) return
    event.preventDefault()
    void Promise.all(running).then(() => app.quit())
  })
}
