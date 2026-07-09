import type { RefObject } from 'react'
import { PiFolderOpenFill } from 'react-icons/pi'
import { AUDIO_MIME_TYPES } from '../../shared/local-audio'
import type { AssetType } from '../../shared/types/investigation.types'
import { t } from '../../shared/i18n'
import { useLocale } from '../../shared/i18n/use-locale'
import { ASSET_TYPES, isEffect, typeLabel } from './sounds'

const ACCEPT = Object.keys(AUDIO_MIME_TYPES).join(',')

type ImportBarProps = {
  type: AssetType
  progress: { current: number; total: number } | null
  inputRef: RefObject<HTMLInputElement | null>
  onType: (type: AssetType) => void
  onFiles: (files: File[]) => void
}

export default function ImportBar({ type, progress, inputRef, onType, onFiles }: ImportBarProps) {
  useLocale()
  const isBusy = progress !== null

  return (
    <div className="library-import">
      <label>
        {t('library.importAs')}{' '}
        <select value={type} onChange={(e) => onType(e.target.value as AssetType)}>
          {ASSET_TYPES.map((value) => <option key={value} value={value}>{typeLabel(value)}</option>)}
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
            <span>{isEffect(type) ? t('library.upTo10Each') : t('library.cutKeepsOriginal')}</span>
          </>
        )}
      </p>
    </div>
  )
}
