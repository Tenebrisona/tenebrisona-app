import { useId, useRef } from 'react'
import { PiPlayFill, PiStopFill } from 'react-icons/pi'
import { t } from '../../shared/i18n'
import { useLocale } from '../../shared/i18n/use-locale'
import { isTrimmed } from '../../shared/trim'
import CutTrack from './CutTrack'
import { clampIntro, introRange } from './card-draft'
import { formatTime } from '../../shared/format-time'
import { toTrim } from './editor'
import type { Cut, CutSide } from './editor'

/** How much is played before the end, to check the loop seam or the ending. */
const TAIL_MS = 2000

export type TimeField = CutSide | 'intro'

const percentage = (progress: number) => `${Math.floor(progress * 100)}%`

type CutSectionProps = {
  /** Null while the file is read, and when it cannot be. */
  read: { progress: number; peaks?: Float32Array | null } | null
  isUnreadable: boolean
  /** Of the reading. */
  progress: number
  duration: number
  cut: Cut | null
  /** Already checked against the cut. */
  intro: number | null
  /** The introduction that was there no longer fits the cut. */
  isIntroLost: boolean
  loops: boolean
  playing: boolean
  playFailed: boolean
  position: number | null
  /** What is being typed in the time fields; kept while it is not a valid time. */
  typed: Partial<Record<TimeField, string>>
  error: 'time' | 'intro' | null
  onType: (field: TimeField, text: string) => void
  onCommit: (field: TimeField) => void
  onCut: (cut: Cut) => void
  onIntro: (ms: number | null) => void
  onPlay: (from?: number) => void
  onStop: () => void
  onHere: (side: CutSide) => void
  /** Where it is playing, in milliseconds. */
  heard: () => number | null
}

/** The wave, the cut points, the end of the introduction and the transport. */
export default function CutSection(props: CutSectionProps) {
  useLocale()
  const { read, duration, cut, intro, loops, playing, typed, error, onCut, onIntro, onPlay, onStop, onHere } = props
  const id = useId()
  const playButton = useRef<HTMLButtonElement>(null)
  const isDrawing = read !== null && read.peaks !== null && read.progress < 1

  /** This button is about to be disabled or gone. */
  const focusPlay = () => playButton.current?.focus()

  const timeField = (field: TimeField, label: string, value: string, placeholder?: string) => (
    <div className="field">
      <label htmlFor={`${id}-${field}`}>{label}</label>
      <input
        id={`${id}-${field}`}
        type="text"
        value={typed[field] ?? value}
        placeholder={placeholder}
        autoComplete="off"
        aria-invalid={error !== null && typed[field] !== undefined}
        aria-describedby={error ? `${id}-error` : undefined}
        onChange={(e) => props.onType(field, e.target.value)}
        onBlur={() => props.onCommit(field)}
        onKeyDown={(e) => {
          if (e.key !== 'Enter') return
          e.preventDefault()
          props.onCommit(field)
        }}
      />
    </div>
  )

  return (
    <section className="library-cut" aria-label={t('editor.cut')}>
      {!props.isUnreadable && !read && (
        <div className="hint library-loading">
          <p role="status">{t('editor.reading')}</p>
          {props.progress > 0 && <p aria-hidden="true">{percentage(props.progress)}</p>}
        </div>
      )}
      {props.isUnreadable && (
        <p className="message is-error" role="alert">
          {t('editor.unreadable')}
        </p>
      )}
      {read && cut && (
        <>
          <div className="library-wave">
            <CutTrack
              peaks={read.peaks ?? null}
              duration={duration}
              cut={cut}
              position={props.position}
              intro={loops ? intro : null}
              onIntro={onIntro}
              onChange={onCut}
              onListenFrom={onPlay}
            />
          </div>
          <div className="library-times">
            {timeField('start', t('editor.start'), formatTime(cut.start))}
            {timeField('end', t('editor.end'), formatTime(cut.end))}
            {loops && timeField('intro', t('editor.intro.end'), intro === null ? '' : formatTime(intro), t('editor.intro.none'))}
            <p className="hint">{t('editor.fileLength', { time: formatTime(duration) })}</p>
            {isDrawing && <p className="hint library-drawing">{t('editor.drawing', { percent: percentage(read.progress) })}</p>}
          </div>
          {error && (
            <p id={`${id}-error`} className="library-field-error" role="alert">
              {t(error === 'time' ? 'editor.badTime' : 'editor.intro.invalid')}
            </p>
          )}
          <div className="library-transport">
            <button ref={playButton} type="button" onClick={() => (playing ? onStop() : onPlay())}>
              {playing ? <PiStopFill aria-hidden="true" /> : <PiPlayFill aria-hidden="true" />}
              {playing ? t('editor.stop') : t('editor.listen')}
            </button>
            <button type="button" onClick={() => onPlay(Math.max(cut.start, cut.end - TAIL_MS))}>
              {loops ? t('editor.listenSeam') : t('editor.listenEnd')}
            </button>
            {(['start', 'end'] as const).map((side) => (
              <button
                key={side}
                type="button"
                disabled={!playing}
                onClick={() => {
                  onHere(side)
                  focusPlay()
                }}
              >
                {t(side === 'start' ? 'editor.startHere' : 'editor.endHere')}
              </button>
            ))}
            {loops && (
              <button
                type="button"
                disabled={!playing || !introRange(cut)}
                onClick={() => {
                  const at = props.heard()
                  if (at !== null) onIntro(clampIntro(cut, at))
                }}
              >
                {t('editor.intro.mark')}
              </button>
            )}
            {loops && intro !== null && (
              <button
                type="button"
                onClick={() => {
                  onIntro(null)
                  focusPlay()
                }}
              >
                {t('editor.intro.clear')}
              </button>
            )}
            <button
              type="button"
              disabled={!isTrimmed(toTrim(cut, duration))}
              onClick={() => {
                onCut({ start: 0, end: duration })
                focusPlay()
              }}
            >
              {t('editor.wholeAudio')}
            </button>
          </div>
          {loops && intro !== null && <p className="hint">{t('editor.intro.hint')}</p>}
          {props.playFailed && <p className="message is-error" role="alert">{t('editor.playFailed')}</p>}
        </>
      )}
      {props.isIntroLost && <p className="message is-warning" role="status">{t('editor.intro.lost')}</p>}
      <p className="hint">{t('editor.originalHint')}</p>
    </section>
  )
}
