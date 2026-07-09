import { useRef } from 'react'
import type { KeyboardEvent, PointerEvent } from 'react'
import { t } from '../../shared/i18n'
import { useLocale } from '../../shared/i18n/use-locale'
import { cutRange, formatTime, moveHandle } from './editor'
import type { Cut, CutSide } from './editor'
import Waveform from './Waveform'

const HANDLE_LABELS = { start: 'editor.cutStart', end: 'editor.cutEnd' } as const

type CutTrackProps = {
  peaks: Float32Array | null
  /** Milliseconds, like the cut and the position. */
  duration: number
  cut: Cut
  position: number | null
  onChange: (cut: Cut) => void
  onListenFrom: (ms: number) => void
}

export default function CutTrack({ peaks, duration, cut, position, onChange, onListenFrom }: CutTrackProps) {
  useLocale()
  const trackRef = useRef<HTMLDivElement>(null)
  /** Distance from the pointer to the handle's time, so grabbing it does not move it. */
  const grabOffset = useRef(0)

  const percent = (ms: number) => `${duration > 0 ? Math.min(100, (ms / duration) * 100) : 0}%`

  const timeAt = (clientX: number) => {
    const rect = trackRef.current?.getBoundingClientRect()
    if (!rect || rect.width === 0) return 0
    return Math.round(Math.min(1, Math.max(0, (clientX - rect.left) / rect.width)) * duration)
  }

  const move = (side: CutSide, value: number) => onChange(moveHandle(cut, side, value, duration))

  const onKeyDown = (e: KeyboardEvent, side: CutSide) => {
    const step = e.shiftKey ? 100 : 10
    const { min, max } = cutRange(cut, side, duration)
    const targets: Record<string, number> = {
      ArrowLeft: cut[side] - step,
      ArrowDown: cut[side] - step,
      ArrowRight: cut[side] + step,
      ArrowUp: cut[side] + step,
      PageDown: cut[side] - 1000,
      PageUp: cut[side] + 1000,
      Home: min,
      End: max
    }
    if (!(e.key in targets)) return
    e.preventDefault()
    move(side, targets[e.key])
  }

  const onPointerDown = (e: PointerEvent<HTMLDivElement>, side: CutSide) => {
    if (e.button !== 0) return
    e.preventDefault()
    e.currentTarget.focus()
    e.currentTarget.setPointerCapture(e.pointerId)
    grabOffset.current = cut[side] - timeAt(e.clientX)
  }

  const handle = (side: CutSide) => {
    const { min, max } = cutRange(cut, side, duration)
    return (
      <div
        role="slider"
        tabIndex={0}
        className={`library-handle is-${side}`}
        style={{ left: percent(cut[side]) }}
        aria-label={t(HANDLE_LABELS[side])}
        aria-valuemin={min}
        aria-valuemax={max}
        aria-valuenow={cut[side]}
        aria-valuetext={formatTime(cut[side])}
        onKeyDown={(e) => onKeyDown(e, side)}
        onPointerDown={(e) => onPointerDown(e, side)}
        onPointerMove={(e) => {
          if (e.currentTarget.hasPointerCapture(e.pointerId)) move(side, timeAt(e.clientX) + grabOffset.current)
        }}
        onClick={(e) => e.stopPropagation()}
      />
    )
  }

  return (
    <div ref={trackRef} className="library-track" onClick={(e) => onListenFrom(timeAt(e.clientX))}>
      {peaks && <Waveform peaks={peaks} />}
      <div className="library-dim" style={{ left: 0, width: percent(cut.start) }} />
      <div className="library-dim" style={{ left: percent(cut.end), right: 0 }} />
      {position !== null && <div className="library-playhead" style={{ left: percent(position) }} />}
      {handle('start')}
      {handle('end')}
    </div>
  )
}
