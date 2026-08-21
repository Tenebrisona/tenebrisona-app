import { PiMusicNotesFill, PiWaveformBold } from 'react-icons/pi'
import { keyLabel } from '../../shared/harmony'
import { formatNumber, t } from '../../shared/i18n'
import { useLocale } from '../../shared/i18n/use-locale'
import type { Asset } from '../../shared/types/investigation.types'
import { useAnalysisStore } from './analysis.store'

/** Under this, the estimate is shown as a doubt. */
const CERTAIN = 0.5

type HarmonyCellsProps = {
  asset: Asset
  onMatch: (asset: Asset) => void
}

/** Tempo and key of a music or ambience, one per column, or why both are missing. */
export default function HarmonyCells({ asset, onMatch }: HarmonyCellsProps) {
  useLocale()
  const state = useAnalysisStore((s) => s.states[asset.id])
  const enqueue = useAnalysisStore((s) => s.enqueue)
  const { bpm, key, title } = asset
  const result = state?.status === 'done' ? state.result : null

  if (bpm === null && key === null) {
    const canAnalyze = !state || state.status === 'failed'
    return (
      <div className="library-wide-cell">
        {state && <span>{state.status === 'done' ? t('library.noPulseNoKey') : t(`library.analysis.${state.status}`)}</span>}
        {canAnalyze && (
          <button
            type="button"
            className="is-quiet"
            data-control="analyze"
            aria-label={t('library.analyzeOf', { title })}
            onClick={(e) => {
              // This button is about to become a status
              e.currentTarget.closest('[data-sound]')?.querySelector<HTMLElement>('.library-row-actions button')?.focus()
              enqueue(asset.id)
            }}
          >
            <PiWaveformBold aria-hidden="true" />
            {t('library.analyze')}
          </button>
        )}
      </div>
    )
  }

  const isUnsure = (estimate?: { confidence: number } | null) => estimate && estimate.confidence < CERTAIN
  return (
    <>
      <div className="library-bpm">
        {isUnsure(result?.tempo) && <span>{t('library.unsure')}</span>}
        {bpm !== null && <span className="badge numeric">{formatNumber(bpm)} BPM</span>}
        {bpm === null && result && <span>{t('library.noPulse')}</span>}
      </div>
      <div className="library-key">
        {key === null && result && <span>{t('library.noKey')}</span>}
        {key !== null && (asset.type === 'music' ? (
          <button
            type="button"
            className="is-quiet"
            data-control="matches"
            aria-label={t('library.seeMatchesOf', { key: keyLabel(key), title })}
            title={t('library.seeMatches')}
            onClick={() => onMatch(asset)}
          >
            <span className="badge">{keyLabel(key)} <PiMusicNotesFill aria-hidden="true" /></span>
          </button>
        ) : (
          <span className="badge">{keyLabel(key)}</span>
        ))}
        {isUnsure(result?.key) && <span>{t('library.unsure')}</span>}
      </div>
    </>
  )
}
