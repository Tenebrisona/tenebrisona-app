import { useEffect, useId } from 'react'
import { NOTES_MAX_LENGTH } from '../../shared/types/investigation.types'
import type { Investigation } from '../../shared/types/investigation.types'
import { useNotesStore } from '../investigations/notes.store'
import Readiness from './Readiness'
import type { TabId } from './tabs'
import { t } from '../../shared/i18n'
import { useLocale } from '../../shared/i18n/use-locale'

type DossierPanelProps = {
  investigation: Investigation
  onTab: (tab: TabId) => void
}

/** DossierPanel — the notes of the investigation, saved while they are written, and what is ready for tonight. */
export default function DossierPanel({ investigation, onTab }: DossierPanelProps) {
  useLocale()
  const { id, notes } = investigation
  const draft = useNotesStore((s) => s.drafts[id])
  const hasSaveError = useNotesStore((s) => s.hasSaveError)
  const write = useNotesStore((s) => s.write)
  const field = useId()
  useEffect(() => () => void useNotesStore.getState().flush(), [])

  return (
    <div className="dossier">
      <Readiness investigation={investigation} variant="list" onTab={onTab} />
      <div className="dossier-notes">
        <h3><label htmlFor={field}>{t('dossier.notes')}</label></h3>
        <textarea
          id={field}
          value={draft ?? notes}
          maxLength={NOTES_MAX_LENGTH}
          placeholder={t('dossier.placeholder')}
          aria-describedby={`${field}-state`}
          onChange={(e) => write(id, e.target.value)}
          onBlur={() => void useNotesStore.getState().flush()}
        />
        {hasSaveError
          ? <p id={`${field}-state`} className="message is-error" role="alert">{t('dossier.notSaved')}</p>
          : <p id={`${field}-state`} className="hint">{t(draft === undefined ? 'dossier.saved' : 'dossier.saving')}</p>}
      </div>
    </div>
  )
}
