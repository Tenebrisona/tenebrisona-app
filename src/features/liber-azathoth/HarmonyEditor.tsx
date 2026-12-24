import { useId, useRef } from 'react'
import { keyLabel, MAX_BPM, MIN_BPM, MUSICAL_KEYS } from '../../shared/harmony'
import type { MusicalKey } from '../../shared/harmony'
import { t } from '../../shared/i18n'
import { useLocale } from '../../shared/i18n/use-locale'
import { scaleBpm } from './editor'

/** The analysis may count every other beat, or two for each one. */
const SCALES = [
  { factor: 0.5, sign: '½', name: 'editor.halfTempo' },
  { factor: 2, sign: '×2', name: 'editor.doubleTempo' }
] as const

type HarmonyEditorProps = {
  bpm: string
  musicalKey: MusicalKey | null
  isBpmInvalid: boolean
  onBpm: (text: string) => void
  onKey: (key: MusicalKey | null) => void
}

/** Corrects or clears what the analysis found. */
export default function HarmonyEditor({ bpm, musicalKey, isBpmInvalid, onBpm, onKey }: HarmonyEditorProps) {
  useLocale()
  const id = useId()
  const bpmRef = useRef<HTMLInputElement>(null)

  return (
    <div className="library-harmony">
      <div className="field">
        <label htmlFor={`${id}-bpm`}>{t('editor.bpm')}</label>
        <input
          ref={bpmRef}
          id={`${id}-bpm`}
          type="text"
          inputMode="decimal"
          value={bpm}
          autoComplete="off"
          placeholder={t('editor.noPulse')}
          aria-invalid={isBpmInvalid}
          aria-describedby={isBpmInvalid ? `${id}-error` : undefined}
          onChange={(e) => onBpm(e.target.value)}
        />
      </div>
      <div className="library-scales">
        {SCALES.map(({ factor, sign, name }) => {
          const scaled = scaleBpm(bpm, factor)
          return (
            <button
              key={factor}
              type="button"
              className="is-icon"
              aria-label={t(name)}
              title={t(name)}
              disabled={scaled === null}
              onClick={() => {
                if (scaled === null) return
                onBpm(scaled)
                if (scaleBpm(scaled, factor) === null) bpmRef.current?.focus() // this button is about to be disabled
              }}
            >
              {sign}
            </button>
          )
        })}
      </div>
      <div className="field">
        <label htmlFor={`${id}-key`}>{t('editor.key')}</label>
        <select id={`${id}-key`} value={musicalKey ?? ''} onChange={(e) => onKey((e.target.value || null) as MusicalKey | null)}>
          <option value="">{t('editor.noKey')}</option>
          {MUSICAL_KEYS.map((key) => <option key={key} value={key}>{keyLabel(key)}</option>)}
        </select>
      </div>
      <button
        type="button"
        className="is-quiet"
        aria-label={t('editor.clearHarmony')}
        disabled={bpm === '' && musicalKey === null}
        onClick={() => {
          onBpm('')
          onKey(null)
          bpmRef.current?.focus() // this button is about to be disabled
        }}
      >
        {t('editor.clear')}
      </button>
      {isBpmInvalid && (
        <p id={`${id}-error`} className="library-field-error" role="alert">
          {t('editor.badBpm', { min: MIN_BPM, max: MAX_BPM })}
        </p>
      )}
    </div>
  )
}
