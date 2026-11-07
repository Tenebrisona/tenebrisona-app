import { formatNumber } from './i18n'

/** "m:ss,mmm" ("m:ss.mmm" in English), or "h:mm:ss,mmm" from one hour. `compact` drops trailing zeros, keeping one decimal. */
export function formatTime(ms: number, { compact = false } = {}): string {
  const total = Math.max(0, Math.round(ms))
  const hours = Math.floor(total / 3_600_000)
  const minutes = Math.floor(total / 60_000) % 60
  const seconds = String(Math.floor(total / 1000) % 60).padStart(2, '0')
  let fraction = String(total % 1000).padStart(3, '0')
  if (compact) fraction = fraction.replace(/(?<=.)0+$/, '')
  const clock = hours > 0 ? `${hours}:${String(minutes).padStart(2, '0')}` : String(minutes)
  // The decimal mark of the language
  return `${clock}:${seconds}${formatNumber(0.5).charAt(1)}${fraction}`
}

/** "m:ss", or "h:mm:ss" from one hour: what a list needs of a length. */
export function formatDuration(ms: number): string {
  // A knock on the door lasts something
  const total = Math.max(1, Math.round(ms / 1000))
  const [hours, minutes, seconds] = [Math.floor(total / 3600), Math.floor(total / 60) % 60, total % 60]
  const two = (value: number) => String(value).padStart(2, '0')
  return hours > 0 ? `${hours}:${two(minutes)}:${two(seconds)}` : `${minutes}:${two(seconds)}`
}
