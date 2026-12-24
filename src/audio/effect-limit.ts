import { MAX_DECODED_SECONDS } from './AssetSource'

const PROBE_TIMEOUT_MS = 15_000

/** The file is too long to be an effect, which is decoded into memory. */
export class EffectTooLongError extends Error {
  constructor() {
    super(`Effects can have up to ${MAX_DECODED_SECONDS} seconds`)
    this.name = 'EffectTooLongError'
  }
}

/** Reads only the metadata of the file at this URL. Throws EffectTooLongError when it goes over the limit. */
export async function assertEffectLength(url: string): Promise<void> {
  const duration = await readSeconds(url)
  if (duration > MAX_DECODED_SECONDS) throw new EffectTooLongError()
}

/** How long the file at this URL is, in seconds. It reads only the metadata, unless the file does not declare it. */
export function readSeconds(url: string): Promise<number> {
  return new Promise((resolve, reject) => {
    const element = new Audio()
    const listeners = new AbortController()
    const options = { signal: listeners.signal }
    const settle = (action: () => void) => {
      clearTimeout(timeout)
      listeners.abort()
      element.removeAttribute('src')
      element.load()
      action()
    }
    const fail = () => settle(() => reject(new Error('The duration of the file cannot be read')))
    const timeout = setTimeout(fail, PROBE_TIMEOUT_MS)
    const check = () => {
      const { duration } = element
      if (Number.isFinite(duration)) settle(() => resolve(duration))
    }

    element.addEventListener(
      'loadedmetadata',
      () => {
        check()
        // Some recordings do not declare a duration: seeking past the end makes the browser find it.
        if (element.duration === Infinity) element.currentTime = Number.MAX_SAFE_INTEGER
      },
      options
    )
    element.addEventListener('durationchange', check, options)
    element.addEventListener('error', fail, options)
    element.crossOrigin = 'anonymous'
    element.preload = 'metadata'
    element.src = url
  })
}
