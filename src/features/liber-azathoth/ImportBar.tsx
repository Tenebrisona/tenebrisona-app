import type { RefObject } from 'react'
import { PiFolderOpenFill } from 'react-icons/pi'
import { AUDIO_MIME_TYPES } from '../../shared/local-audio'
import { t } from '../../shared/i18n'
import { useLocale } from '../../shared/i18n/use-locale'
import ImportLink from './ImportLink'
import { importTypeLabel, isShortOnly } from './import-type'
import type { ImportType } from './import-type'
import { ASSET_TYPES } from '../../shared/sounds'
import './import.css'

const ACCEPT = Object.keys(AUDIO_MIME_TYPES).join(',')

type ImportBarProps = {
  type: ImportType
  progress: { current: number; total: number } | null
  inputRef: RefObject<HTMLInputElement | null>
  onType: (type: ImportType) => void
  onFiles: (files: File[]) => void
}

export default function ImportBar({ type, progress, inputRef, onType, onFiles }: ImportBarProps) {
  useLocale()
  const isBusy = progress !== null

  return (
    <div className="library-import">
      <label>
        {t('library.importAs')}{' '}
        <select value={type} onChange={(e) => onType(e.target.value as ImportType)}>
          {(['auto', ...ASSET_TYPES] as const).map((value) => <option key={value} value={value}>{importTypeLabel(value)}</option>)}
        </select>
      </label>
      {/* The input is only out of sight: it keeps the focus, the keyboard and its name */}
      <label className={`library-file ${isBusy ? 'is-busy' : ''}`}>
        <PiFolderOpenFill aria-hidden="true" />
        {t('library.chooseFiles')}
        <input
          ref={inputRef}
          className="visually-hidden"
          type="file"
          multiple
          accept={ACCEPT}
          aria-disabled={isBusy}
          // Disabling it would drop the focus in the middle of the import
          onClick={(e) => isBusy && e.preventDefault()}
          onChange={(e) => {
            const files = [...(e.target.files ?? [])]
            e.target.value = '' // lets the same file be chosen again
            onFiles(files)
          }}
        />
      </label>
      <p className="hint numeric" role="status">
        {progress ? (
          t('library.importing', { current: progress.current, total: progress.total })
        ) : (
          <>
            <span>{t('library.orDrag')}</span>{' '}
            <span>{isShortOnly(type) ? t('library.upTo10Each') : t('library.cutKeepsOriginal')}</span>
          </>
        )}
      </p>
      <ImportLink type={type} />
    </div>
  )
}
