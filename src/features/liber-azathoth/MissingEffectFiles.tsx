import { PiWarningFill } from 'react-icons/pi'
import { t } from '../../shared/i18n'
import { useLocale } from '../../shared/i18n/use-locale'
import Notice from './Notice'

type MissingEffectFilesProps = {
  count: number
  isBusy: boolean
  isSearching: boolean
  error: string | null
  onFindFolder: () => void
  onDismissError: () => void
}

/** For a folder of effects that was moved. A single file has its button in its own row. */
export default function MissingEffectFiles({ count, isBusy, isSearching, error, onFindFolder, onDismissError }: MissingEffectFilesProps) {
  useLocale()
  return (
    <>
      {count > 1 && (
        <div className="message is-warning library-notice">
          <PiWarningFill aria-hidden="true" />
          <p role="status">{t('library.missingInEffects', { count })}</p>
          <button type="button" aria-disabled={isBusy} onClick={() => !isBusy && onFindFolder()}>
            {t(isSearching ? 'library.searching' : 'library.findFolder')}
          </button>
        </div>
      )}
      {error && <Notice tone="is-error" onClose={onDismissError}>{error}</Notice>}
    </>
  )
}
