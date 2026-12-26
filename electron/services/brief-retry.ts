/**
 * Another copy of the app that is still closing holds its files for a moment, above all on Windows. These waits
 * stop the main process, so they are few and short, and only before there is a window to freeze.
 */
const RETRY_WAITS_MS: readonly number[] = [50, 150, 350]
/** For the lock and the folder of the data: Chromium may take over a second to let go of them. */
export const CLOSING_COPY_WAITS_MS: readonly number[] = [...RETRY_WAITS_MS, 700, 1200]

const sleepSync = (ms: number) => void Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, ms)

/** Tries again while `isPassing` says that the failure may go away. Then it ends as the last attempt did. */
export function retryBriefly<T>(
  attempt: (isLast: boolean) => T, isPassing: (error: unknown) => boolean, waits = RETRY_WAITS_MS, sleep: (ms: number) => void = sleepSync
): T {
  for (const wait of waits) {
    try {
      return attempt(false)
    } catch (error) {
      if (!isPassing(error)) throw error
      sleep(wait)
    }
  }
  return attempt(true)
}
