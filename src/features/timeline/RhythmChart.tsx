import { useCallback, useMemo, useState } from 'react'
import type { KeyboardEvent, PointerEvent } from 'react'
import { PiSpiralBold } from 'react-icons/pi'
import { eventKindLabel, formatClock, formatDay, formatTime, LEVEL_NUMERALS as NUMERALS } from '../../shared/timeline'
import type { Sitting, TimelineEvent } from '../../shared/timeline'
import { closestEvent, layoutLabels, positionOf, timeTicks } from './rhythm'
import type { LevelSpan, Rhythm } from './rhythm'
import { t } from '../../shared/i18n'
import { useLocale } from '../../shared/i18n/use-locale'

const percent = (value: number) => `${value * 100}%`
/** Events closer than this to the one under the cursor are read together. */
const REACH_PX = 5
const TIP_EVENTS = 3
const PAGE = 10

interface RhythmChartProps {
  sitting: Sitting
  rhythm: Rhythm
  /** The ones that the filter shows, at least one. */
  events: TimelineEvent[]
  eventsLabel: string
}

/** Drawn as steps, so a level that lasted a few seconds is still a visible spike. */
const stepsOf = (levels: LevelSpan[]) =>
  levels.map(({ to, level }, i) => `${i === 0 ? 'M0,' : 'V'}${3 - level}H${to * 100}`).join('')

/**
 * RhythmChart — how the tension went, in two panels that share the time: the
 * level of the Mythos Meter, and the Sanity lost, with the bouts. Below them,
 * a tick for each event of the filter. The table has the same data.
 */
export default function RhythmChart({ sitting, rhythm, events, eventsLabel }: RhythmChartProps) {
  const locale = useLocale()
  // Where the reading stopped is kept after it closes, so the arrows go on from there
  const [cursor, setCursor] = useState({ index: 0, reach: 0, isOpen: false })
  const close = () => setCursor((now) => ({ ...now, isOpen: false }))
  const { levels, losses, bouts, breaks } = rhythm
  // The numerals are laid out in px: what fits side by side depends on the window
  const [plot, setPlot] = useState({ width: 0, height: 0 })
  const measure = useCallback((node: HTMLDivElement) => {
    const observer = new ResizeObserver(([{ contentRect }]) => setPlot({ width: contentRect.width, height: contentRect.height }))
    observer.observe(node)
    return () => observer.disconnect()
  }, [])
  // The word before a numeral has another width in each language
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const labels = useMemo(() => (plot.width > 0 ? layoutLabels(levels, plot.width, plot.height, breaks) : []), [levels, breaks, plot, locale])
  const ticks = useMemo(() => timeTicks(sitting), [sitting])
  const steps = useMemo(() => stepsOf(levels), [levels])
  const marks = useMemo(
    () => events.map(({ at }) => `M${positionOf(sitting, at) * 100},0V1`).join(''),
    [sitting, events]
  )
  const worst = losses.reduce<Rhythm['losses'][number] | null>((max, loss) => (max && max.points >= loss.points ? max : loss), null)

  const follow = (e: PointerEvent<HTMLDivElement>) => {
    const { left, width } = e.currentTarget.getBoundingClientRect()
    setCursor({ index: closestEvent(sitting, events, (e.clientX - left) / width), reach: REACH_PX / width, isOpen: true })
  }

  const move = (e: KeyboardEvent) => {
    if (e.key === 'Escape' && cursor.isOpen) {
      e.stopPropagation()
      close()
      return
    }
    const now = cursor.index
    const next = {
      ArrowRight: now + 1, ArrowUp: now + 1, ArrowLeft: now - 1, ArrowDown: now - 1,
      PageUp: now + PAGE, PageDown: now - PAGE, Home: 0, End: events.length - 1
    }[e.key]
    if (next === undefined) return
    e.preventDefault()
    setCursor({ index: Math.min(events.length - 1, Math.max(0, next)), reach: 0, isOpen: true })
  }

  const active = events[cursor.index]
  const at = positionOf(sitting, active.at)
  // With the keyboard each event has its own stop; the pointer cannot tell very close ones apart
  const near = cursor.reach === 0
    ? [active]
    : events.filter((event) => Math.abs(positionOf(sitting, event.at) - at) <= cursor.reach)
  // The one under the cursor is always among those with a text
  const first = Math.max(0, Math.min(near.indexOf(active) - 1, near.length - TIP_EVENTS))
  // A change in the very last moment has no stretch of its own
  const level = active.type === 'mythos_level_change' && typeof active.payload.to === 'number'
    ? active.payload.to
    : levels.find(({ from, to }) => at >= from && at < to)?.level ?? levels.at(-1)?.level
  const levelText = level === undefined ? '' : t('timeline.tensionAt', { numeral: NUMERALS[level] })

  return (
    <figure className="rhythm">
      <span className="rhythm-label is-levels">{t('timeline.tension')}</span>
      {levels.length > 0 && (
        <div className="rhythm-scale" aria-hidden="true">
          {[1, 2, 3].map((value) => <span key={value} style={{ bottom: percent(value / 3) }}>{NUMERALS[value]}</span>)}
        </div>
      )}
      {bouts.length > 0 && <span className="rhythm-label is-bouts"><PiSpiralBold aria-hidden="true" /> {t('timeline.bouts')}</span>}
      <span className="rhythm-label is-losses">{t('timeline.sanityLostAxis')}</span>
      <span className="rhythm-label is-events">{eventsLabel}</span>
      <div
        className="rhythm-plot"
        role="slider"
        tabIndex={0}
        aria-label={t('timeline.rhythm', { day: formatDay(sitting.start), time: formatClock(sitting.start) })}
        aria-valuemin={1}
        aria-valuemax={events.length}
        aria-valuenow={cursor.index + 1}
        aria-valuetext={`${formatTime(active.at)}, ${eventKindLabel(active.group)}: ${active.text}. ${levelText}`.trim()}
        onPointerMove={follow}
        onPointerDown={follow}
        onPointerLeave={close}
        onFocus={(e) => {
          if (e.currentTarget.matches(':focus-visible')) setCursor((now) => (now.isOpen ? now : { ...now, reach: 0, isOpen: true }))
        }}
        onBlur={close}
        onKeyDown={move}
      >
        {ticks.map(({ at }) => <i key={at} className="rhythm-grid" style={{ left: percent(at) }} />)}
        {breaks.map(({ from, to }) => <i key={from} className="rhythm-break" style={{ left: percent(from), width: percent(to - from) }} />)}
        <div ref={measure} className="rhythm-levels">
          {levels.length === 0 && <p>{t('timeline.noLevelChange')}</p>}
          {levels.length > 0 && (
            <svg viewBox="0 0 100 3" preserveAspectRatio="none" aria-hidden="true">
              <path className="rhythm-area" d={`${steps}V3H0Z`} />
              <path className="rhythm-steps" d={steps} />
            </svg>
          )}
          {labels.map((label) => (
            <b key={`${label.level}-${label.x}`} style={{ left: percent(label.x / plot.width), bottom: percent(label.level / 3) }}>
              {label.hasWord && <i>{t('timeline.levelWord')}</i>}{label.text}
            </b>
          ))}
        </div>
        {bouts.length > 0 && (
          <div className="rhythm-bouts">
            {bouts.map(({ at, event }) => <PiSpiralBold key={event.id} aria-hidden="true" style={{ left: percent(at) }} />)}
          </div>
        )}
        <div className="rhythm-losses">
          {!worst && <p>{t('timeline.noLoss')}</p>}
          {worst && losses.map(({ at, points, event }) => (
            <span key={event.id} style={{ left: percent(at), height: percent(points / worst.points) }} />
          ))}
          {worst && (
            <b style={worst.at < 0.5 ? { left: percent(worst.at) } : { right: percent(1 - worst.at) }}>{worst.points}</b>
          )}
        </div>
        <svg className="rhythm-events" viewBox="0 0 100 1" preserveAspectRatio="none" aria-hidden="true">
          <path d={marks} />
        </svg>
        {cursor.isOpen && (
          <>
            <i className="rhythm-cursor" style={{ left: percent(at) }} />
            <div className="rhythm-tip" style={at < 0.5 ? { left: percent(at) } : { right: percent(1 - at) }}>
              {near.slice(first, first + TIP_EVENTS).map((event) => (
                <p key={event.id}>
                  <strong>{formatTime(event.at)}</strong> {eventKindLabel(event.group)}
                  <span>{event.text}</span>
                </p>
              ))}
              {near.length > TIP_EVENTS && <p>{t('timeline.andMore', { count: near.length - TIP_EVENTS })}</p>}
              {levelText && <p>{levelText}</p>}
            </div>
          </>
        )}
      </div>
      <div className="rhythm-times" aria-hidden="true">
        <span>{formatClock(sitting.start)}</span>
        {ticks.map(({ at, time }) => <span key={at} style={{ left: percent(at) }}>{formatClock(time)}</span>)}
        <span>{formatClock(sitting.end)}</span>
      </div>
      {breaks.length > 0 && <figcaption className="rhythm-key"><i aria-hidden="true" />{t('timeline.breakKey')}</figcaption>}
    </figure>
  )
}
