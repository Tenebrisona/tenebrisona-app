import { useId } from 'react'
import { PiStarBold, PiStarFill } from 'react-icons/pi'
import { KEEPER_NOTES_MAX_LENGTH } from '../../shared/asset-metadata'
import { t } from '../../shared/i18n'
import { useLocale } from '../../shared/i18n/use-locale'
import { TITLE_MAX_LENGTH } from '../../shared/types/investigation.types'
import type { CardDraft } from './card-draft'

type EditorIdentityProps = {
  card: CardDraft
  originalName: string | null
  isTitleMissing: boolean
  titleId: string
  onChange: (change: Partial<CardDraft>) => void
}

/** What names the sound, and what the Keeper wants to remember at the table. */
export default function EditorIdentity({ card, originalName, isTitleMissing, titleId, onChange }: EditorIdentityProps) {
  useLocale()
  const id = useId()
  const isFavorite = card.favorite === 1

  return (
    <div className="editor-identity">
      <div className="editor-title">
        <div className="field">
          <label htmlFor={titleId}>{t('editor.card.title')}</label>
          <input
            id={titleId}
            type="text"
            value={card.title}
            maxLength={TITLE_MAX_LENGTH}
            autoComplete="off"
            required
            aria-invalid={isTitleMissing}
            aria-describedby={isTitleMissing ? `${id}-error` : originalName ? `${id}-original` : undefined}
            onChange={(e) => onChange({ title: e.target.value })}
          />
        </div>
        <button type="button" aria-pressed={isFavorite} onClick={() => onChange({ favorite: isFavorite ? 0 : 1 })}>
          {isFavorite ? <PiStarFill aria-hidden="true" /> : <PiStarBold aria-hidden="true" />}
          {t('editor.card.favorite')}
        </button>
      </div>
      {isTitleMissing && <p id={`${id}-error`} className="library-field-error" role="alert">{t('editor.card.titleMissing')}</p>}
      {originalName && <p id={`${id}-original`} className="hint editor-original">{t('editor.card.originalName', { name: originalName })}</p>}
      <div className="field">
        <label htmlFor={`${id}-notes`}>{t('editor.card.notes')}</label>
        <textarea
          id={`${id}-notes`}
          value={card.keeper_notes}
          rows={2}
          maxLength={KEEPER_NOTES_MAX_LENGTH}
          onChange={(e) => onChange({ keeper_notes: e.target.value })}
        />
      </div>
    </div>
  )
}
