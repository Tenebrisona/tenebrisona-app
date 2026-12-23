import { useState } from 'react'
import type { PointerEvent } from 'react'
import { formatTime } from '../../shared/timeline'
import type { Sitting } from '../../shared/timeline'
import type { Rhythm } from './rhythm'

const NUMERALS = ['', 'I', 'II', 'III']
const percent = (value: number) => `${value * 100}%`

/**
 * RhythmChart — how the tension went, in two rows that share the time: the level
 * of the Mythos Meter, and the Sanity lost. The list below has the same data.
 */
export default function RhythmChart({ sitting, rhythm }: { sitting: Sitting; rhythm: Rhythm }) {
  const [cursor, setCursor] = useState<number | null>(null)
  const { start, end } = sitting
  const length = end.getTime() - start.getTime()

  const follow = (e: PointerEvent<HTMLDivElement>) => {
    const box = e.currentTarget.getBoundingClientRect()
    setCursor(Math.min(1, Math.max(0, (e.clientX - box.left) / box.width)))
  }

  const readout = () => {
    if (cursor === null) return 'Passe o cursor para ler um momento.'
    const time = formatTime(new Date(start.getTime() + cursor * length))
    const level = rhythm.levels.find(({ from, to }) => cursor >= from && cursor <= to)?.level
    const marks = [...rhythm.losses, ...rhythm.bouts].filter(({ at }) => Math.abs(at - cursor) < 0.012)
    return [time, level && `nível ${NUMERALS[level]}`, ...marks.slice(0, 3).map(({ event }) => event.text)].filter(Boolean).join(' · ')
  }

  const losses = rhythm.losses.reduce((sum, { points }) => sum + points, 0)
  const top = Math.max(...rhythm.levels.map(({ level }) => level))

  return (
    <figure className="rhythm">
      <div
        className="rhythm-rows"
        role="img"
        aria-label={`Ritmo da sessão: nível máximo ${top}, ${losses} de Sanidade perdidos, surtos: ${rhythm.bouts.length}`}
      >
        <span className="rhythm-label">Tensão</span>
        <span className="rhythm-label">Sanidade perdida (até {rhythm.maxLoss})</span>
        <div className="rhythm-plot" onPointerMove={follow} onPointerLeave={() => setCursor(null)}>
          <div className="rhythm-levels">
            {rhythm.levels.map(({ from, to, level }) => (
              <span key={from} style={{ left: percent(from), width: percent(to - from), height: percent(level / 3) }}>
                {to - from > 0.05 && NUMERALS[level]}
              </span>
            ))}
          </div>
          <div className="rhythm-losses">
            {rhythm.losses.map(({ at, points, event }) => (
              <span key={event.id} style={{ left: percent(at), height: percent(points / rhythm.maxLoss) }} />
            ))}
            {rhythm.bouts.map(({ at, event }) => (
              <b key={event.id} style={{ left: percent(at) }}>✶</b>
            ))}
          </div>
          {cursor !== null && <i className="rhythm-cursor" style={{ left: percent(cursor) }} />}
        </div>
        <div className="rhythm-times">
          <span>{formatTime(start)}</span>
          {rhythm.bouts.length > 0 && <span>✶ surto</span>}
          <span>{formatTime(end)}</span>
        </div>
      </div>
      <figcaption>{readout()}</figcaption>
    </figure>
  )
}
