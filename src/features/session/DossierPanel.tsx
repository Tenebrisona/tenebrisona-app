import type { Investigation } from '../../shared/types/investigation.types'
import NotesEditor from './NotesEditor'
import Readiness from './Readiness'
import type { TabId } from './tabs'
import './dossier.css'

type DossierPanelProps = {
  investigation: Investigation
  onTab: (tab: TabId) => void
}

/** DossierPanel — the notes of the investigation, and what is ready for tonight. */
export default function DossierPanel({ investigation, onTab }: DossierPanelProps) {
  return (
    <div className="dossier">
      <Readiness investigation={investigation} variant="list" onTab={onTab} />
      <NotesEditor investigation={investigation} />
    </div>
  )
}
