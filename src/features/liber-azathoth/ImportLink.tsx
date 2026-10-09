import { useId, useState } from 'react'
import type { FormEvent } from 'react'
import { PiDownloadSimpleFill } from 'react-icons/pi'
import { t } from '../../shared/i18n'
import { useLocale } from '../../shared/i18n/use-locale'
import type { ImportType } from './import-type'
import { useImportStore } from './import.store'

/** Closed until someone wants it: most sounds come from the computer. */
export default function ImportLink({ type }: { type: ImportType }) {
  useLocale()
  const id = useId()
  const [uri, setUri] = useState('')
  const link = useImportStore((s) => s.link)
  const importLink = useImportStore((s) => s.importLink)
  const isDownloading = link === 'downloading'

  const submit = async (event: FormEvent) => {
    event.preventDefault()
    if (!isDownloading && uri.trim() && await importLink(uri.trim(), type)) setUri('')
  }

  return (
    <details className="import-link">
      <summary>{t('library.import.fromLink')}</summary>
      <form onSubmit={(event) => void submit(event)}>
        <div className="field">
          <label htmlFor={id}>{t('library.import.link')}</label>
          <input
            id={id}
            type="url"
            inputMode="url"
            placeholder="https://"
            pattern="https?://.+"
            maxLength={2000}
            required
            aria-describedby={`${id}-hint`}
            value={uri}
            onChange={(e) => setUri(e.target.value)}
          />
        </div>
        {/* Not disabled: the focus would be lost on the button that was just pressed */}
        <button type="submit" aria-disabled={isDownloading}>
          <PiDownloadSimpleFill aria-hidden="true" />
          {t(isDownloading ? 'library.import.downloading' : 'library.import.download')}
        </button>
      </form>
      <p id={`${id}-hint`} className="hint">{t('library.import.linkHint')}</p>
      {(link === 'missing_tool' || link === 'failed') && (
        <p className="message is-error" role="alert">{t(link === 'failed' ? 'library.import.linkFailed' : 'library.import.missingTool')}</p>
      )}
    </details>
  )
}
