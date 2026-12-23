import { PiMusicNotesFill, PiWaveformBold } from 'react-icons/pi'
import { keyLabel } from '../../shared/harmony'
import type { Asset } from '../../shared/types/investigation.types'
import { useAnalysisStore } from './analysis.store'

/** Under this, the estimate is shown as a doubt. */
const CERTAIN = 0.5

const STATUS_TEXT = {
  queued: 'Na fila para analisar',
  analyzing: 'Analisando BPM e tom…',
  'too-long': 'Mais de 10 minutos: preencha BPM e tom em Editar',
  failed: 'A análise falhou'
}

type HarmonyCellsProps = {
  asset: Asset
  onMatch: (asset: Asset) => void
}

/** Tempo and key of a music or ambience, one per column, or why both are missing. */
export default function HarmonyCells({ asset, onMatch }: HarmonyCellsProps) {
  const state = useAnalysisStore((s) => s.states[asset.id])
  const enqueue = useAnalysisStore((s) => s.enqueue)
  const { bpm, key, title } = asset
  const result = state?.status === 'done' ? state.result : null

  if (bpm === null && key === null) {
    const canAnalyze = !state || state.status === 'failed'
    return (
      <div className="library-wide-cell">
        {state && <span>{state.status === 'done' ? 'Sem pulso nem tom claro' : STATUS_TEXT[state.status]}</span>}
        {canAnalyze && (
          <button
            type="button"
            className="is-quiet"
            aria-label={`Analisar ${title}`}
            onClick={(e) => {
              // This button is about to become a status
              e.currentTarget.closest('[data-sound]')?.querySelector<HTMLElement>('.library-row-actions button')?.focus()
              enqueue(asset.id)
            }}
          >
            <PiWaveformBold aria-hidden="true" />
            Analisar BPM e tom
          </button>
        )}
      </div>
    )
  }

  const isUnsure = (estimate?: { confidence: number } | null) => estimate && estimate.confidence < CERTAIN
  return (
    <>
      <div className="library-bpm">
        {isUnsure(result?.tempo) && <span>incerto</span>}
        {bpm !== null && <span className="badge numeric">{bpm.toLocaleString('pt-BR')} BPM</span>}
        {bpm === null && result && <span>sem pulso</span>}
      </div>
      <div className="library-key">
        {key === null && result && <span>sem tom claro</span>}
        {key !== null && (asset.type === 'music' ? (
          <button
            type="button"
            className="is-quiet"
            aria-label={`${keyLabel(key)}: ver músicas que combinam com ${title}`}
            title="Ver músicas que combinam"
            onClick={() => onMatch(asset)}
          >
            <span className="badge">{keyLabel(key)} <PiMusicNotesFill aria-hidden="true" /></span>
          </button>
        ) : (
          <span className="badge">{keyLabel(key)}</span>
        ))}
        {isUnsure(result?.key) && <span>incerto</span>}
      </div>
    </>
  )
}
