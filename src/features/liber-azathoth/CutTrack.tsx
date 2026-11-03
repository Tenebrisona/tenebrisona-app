import { useRef } from 'react'
import type { KeyboardEvent, PointerEvent } from 'react'
import { t } from '../../shared/i18n'
import { useLocale } from '../../shared/i18n/use-locale'
import { clampIntro, introRange } from './card-draft'
import { formatTime } from '../../shared/format-time'
import { cutRange, moveHandle } from './editor'
import type { Cut, CutSide } from './editor'
import Waveform from './Waveform'

const HANDLE_LABELS = { start: 'editor.cutStart', end: 'editor.cutEnd' } as const

type CutTrackProps = {
  peaks: Float32Array | null
  /** Milliseconds, like the cut and the position. */
  duration: number
  cut: Cut
  position: number | null
  /** Where the introduction of a loop ends. Null or omitted when there is none. */
  intro?: number | null
  onIntro?: (ms: number) => void
  onChange: (cut: Cut) => void
  onListenFrom: (ms: number) => void
}

export default function CutTrack({ peaks, duration, cut, position, intro = null, onIntro, onChange, onListenFrom }: CutTrackProps) {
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

  /** One marker of the track, moved by the mouse and by the keys. */
  const slider = (className: string, label: string, value: number, range: { min: number; max: number }, move: (ms: number) => void, name?: string) => {
    const onKeyDown = (e: KeyboardEvent) => {
      const step = e.shiftKey ? 100 : 10
      const targets: Record<string, number> = {
        ArrowLeft: value - step,
        ArrowDown: value - step,
        ArrowRight: value + step,
        ArrowUp: value + step,
        PageDown: value - 1000,
        PageUp: value + 1000,
        Home: range.min,
        End: range.max
      }
      if (!(e.key in targets)) return
      e.preventDefault()
      move(targets[e.key])
    }

    const onPointerDown = (e: PointerEvent<HTMLDivElement>) => {
      if (e.button !== 0) return
      e.preventDefault()
      e.currentTarget.focus()
      e.currentTarget.setPointerCapture(e.pointerId)
      grabOffset.current = value - timeAt(e.clientX)
    }

    return (
      <div
        role="slider"
        tabIndex={0}
        className={className}
        style={{ left: percent(value) }}
        aria-label={label}
        aria-valuemin={range.min}
        aria-valuemax={range.max}
        aria-valuenow={value}
        aria-valuetext={formatTime(value)}
        onKeyDown={onKeyDown}
        onPointerDown={onPointerDown}
        onPointerMove={(e) => {
          if (e.currentTarget.hasPointerCapture(e.pointerId)) move(timeAt(e.clientX) + grabOffset.current)
        }}
        onClick={(e) => e.stopPropagation()}
      >
        {name && <span aria-hidden="true">{name}</span>}
      </div>
    )
  }

  const handle = (side: CutSide) =>
    slider(`library-handle is-${side}`, t(HANDLE_LABELS[side]), cut[side], cutRange(cut, side, duration), (value) =>
      onChange(moveHandle(cut, side, value, duration)))

  const marker = () => {
    const range = introRange(cut)
    if (intro === null || !range) return null
    return slider('library-intro', t('editor.intro.end'), intro, range, (value) => onIntro?.(clampIntro(cut, value)!), t('editor.intro.short'))
  }

  return (
    <div ref={trackRef} className="library-track" onClick={(e) => onListenFrom(timeAt(e.clientX))}>
      {peaks && <Waveform peaks={peaks} />}
      <div className="library-dim" style={{ left: 0, width: percent(cut.start) }} />
      <div className="library-dim" style={{ left: percent(cut.end), right: 0 }} />
      {position !== null && <div className="library-playhead" style={{ left: percent(position) }} />}
      {handle('start')}
      {handle('end')}
      {marker()}
    </div>
  )
}
