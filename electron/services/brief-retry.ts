/**
 * Another copy of the app that is still closing holds its files for a moment, above all on Windows. These waits
 * stop the main process, so they are few, and only before there is a window to freeze. Chromium may take over a
 * second to let go of the folder.
 */
const RETRY_WAITS_MS = [50, 150, 350, 700, 1200] as const

const sleepSync = (ms: number) => void Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, ms)

/** Tries again while `isPassing` says that the failure may go away. Then it ends as the last attempt did. */
export function retryBriefly<T>(attempt: (isLast: boolean) => T, isPassing: (error: unknown) => boolean, sleep: (ms: number) => void = sleepSync): T {
  for (const wait of RETRY_WAITS_MS) {
    try {
      return attempt(false)
    } catch (error) {
      if (!isPassing(error)) throw error
      sleep(wait)
    }
  }
  return attempt(true)
}
