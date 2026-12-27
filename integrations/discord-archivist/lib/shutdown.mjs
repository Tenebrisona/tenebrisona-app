/** Docker and systemd wait about 10 seconds after SIGTERM before they kill the process. */
const PATIENCE_MS = 7000

/** Stops each part, writes the state for the last time, and only then ends. A second signal changes nothing. */
export function createShutdown({ parts, state, warn, exit, patienceMs = PATIENCE_MS }) {
  let ending
  return (code = 0) => (ending ??= (async () => {
    let timer
    const patience = new Promise((resolve) => {
      timer = setTimeout(resolve, patienceMs)
    })
    await Promise.race([Promise.allSettled(parts.map(async (stop) => stop())), patience])
    clearTimeout(timer)
    await state.flush().catch((error) => warn('Could not write the state:', error.message))
    exit(code)
  })())
}
