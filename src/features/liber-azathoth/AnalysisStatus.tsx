import { harmonyLabel } from '../../shared/harmony'
import type { Asset } from '../../shared/types/investigation.types'
import { useAnalysisStore } from './analysis.store'
import type { AnalysisState } from './analysis.store'

/** Under this, the estimate is shown as a doubt. */
const CERTAIN = 0.5

function describe(asset: Asset, state: AnalysisState | undefined): string {
  switch (state?.status) {
    case 'queued':
      return 'Na fila para analisar'
    case 'analyzing':
      return 'Analisando BPM e tom...'
    case 'too-long':
      return 'Longo demais para analisar (até 10 minutos)'
    case 'failed':
      return 'A análise falhou'
    case 'done': {
      const { tempo, key } = state.result
      if (!tempo && !key) return 'Sem pulso nem tom claro'
      const isDoubtful = [tempo, key].some((estimate) => estimate && estimate.confidence < CERTAIN)
      const missing = !tempo ? ', sem pulso claro' : !key ? ', sem tom claro' : ''
      return `${harmonyLabel(asset)}${missing}${isDoubtful ? ' (incerto)' : ''}`
    }
    default:
      return harmonyLabel(asset)
  }
}

/** Tempo and key of a music or ambience, or why they are missing. */
export default function AnalysisStatus({ asset }: { asset: Asset }) {
  const state = useAnalysisStore((s) => s.states[asset.id])
  const enqueue = useAnalysisStore((s) => s.enqueue)
  const text = describe(asset, state)
  const canAnalyze = asset.bpm === null && asset.key === null && (!state || state.status === 'failed')

  return (
    <div className="library-analysis">
      <span className="library-meta" role="status">{text}</span>
      {canAnalyze && (
        <button type="button" aria-label={`Analisar ${asset.title}`} onClick={() => enqueue(asset.id)}>
          Analisar
        </button>
      )}
    </div>
  )
}
