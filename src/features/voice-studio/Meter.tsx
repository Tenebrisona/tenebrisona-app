import { useEffect, useRef } from 'react'
import { formatNumber, t } from '../../shared/i18n'
import { useLocale } from '../../shared/i18n/use-locale'

type MeterProps = {
  label: string
  /** Level now, in the unit below. -Infinity is silence. */
  read: () => number
  isOn: boolean
  unit: 'dB' | 'LUFS'
  min: number
  max: number
}

/** The bar falls slowly, so that a short word can be seen. */
const FALL_PER_SECOND = 1.2
/** The number is an average of speech: faster than this, nobody can read it. */
const NUMBER_EVERY_MS = 250
const AVERAGE_READINGS = 12
/** The pauses do not count: they are this much under the speech. */
const PAUSE_DB = 10

/** Average of the readings, by power, without the pauses. */
function average(readings: readonly number[]): number {
  const loudest = Math.max(-Infinity, ...readings)
  const spoken = readings.filter((db) => Number.isFinite(db) && db > loudest - PAUSE_DB)
  return 10 * Math.log10(spoken.reduce((sum, db) => sum + 10 ** (db / 10), 0) / spoken.length)
}

/** Writes straight to the page: as state, it would render the studio at every frame. */
export default function Meter({ label, read, isOn, unit, min, max }: MeterProps) {
  useLocale()
  const bar = useRef<HTMLSpanElement>(null)
  const value = useRef<HTMLSpanElement>(null)

  useEffect(() => {
    const barNode = bar.current
    const valueNode = value.current
    if (!isOn || !barNode || !valueNode) return
    const readings: number[] = []
    let shown = 0
    let last = performance.now()
    let numberAt = last
    let frame = requestAnimationFrame(function draw(now) {
      const db = read()
      shown = Math.max(Math.min(1, Math.max(0, (db - min) / (max - min))), shown - (FALL_PER_SECOND * (now - last)) / 1000)
      last = now
      barNode.style.transform = `scaleX(${shown})`
      if (now - numberAt >= NUMBER_EVERY_MS) {
        numberAt = now
        readings.push(db)
        if (readings.length > AVERAGE_READINGS) readings.shift()
        const mean = average(readings)
        valueNode.textContent = mean > min ? `${formatNumber(mean, { maximumFractionDigits: 0 })} ${unit}` : t('voiceStudio.silence')
      }
      frame = requestAnimationFrame(draw)
    })
    return () => {
      cancelAnimationFrame(frame)
      barNode.style.transform = ''
      valueNode.textContent = '—'
    }
  }, [isOn, read, unit, min, max])

  return (
    <div className="studio-meter">
      <span>{label}</span>
      <span ref={value} className="numeric">—</span>
      <div className="studio-meter-bar" aria-hidden="true"><span ref={bar} /></div>
    </div>
  )
}
