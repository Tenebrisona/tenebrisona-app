import type { RefObject } from 'react'
import { PiFolderOpenFill } from 'react-icons/pi'
import { AUDIO_MIME_TYPES } from '../../shared/local-audio'
import type { AssetType } from '../../shared/types/investigation.types'
import { TYPE_LABELS, isEffect } from './sounds'

const ACCEPT = Object.keys(AUDIO_MIME_TYPES).join(',')

type ImportBarProps = {
  type: AssetType
  progress: { current: number; total: number } | null
  inputRef: RefObject<HTMLInputElement | null>
  onType: (type: AssetType) => void
  onFiles: (files: File[]) => void
}

export default function ImportBar({ type, progress, inputRef, onType, onFiles }: ImportBarProps) {
  const isBusy = progress !== null

  return (
    <div className="library-import">
      <label>
        Importar como{' '}
        <select value={type} onChange={(e) => onType(e.target.value as AssetType)}>
          {Object.entries(TYPE_LABELS).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
        </select>
      </label>
      {/* The input is only out of sight: it keeps the focus, the keyboard and its name */}
      <label className={`library-file ${isBusy ? 'is-busy' : ''}`}>
        <PiFolderOpenFill aria-hidden="true" />
        Escolher arquivos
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
          `Importando ${progress.current} de ${progress.total}…`
        ) : (
          <>
            <span>Ou arraste-os para cá.</span>{' '}
            <span>{isEffect(type) ? 'Até 10 minutos cada um.' : 'Corte e volume não mudam o original.'}</span>
          </>
        )}
      </p>
    </div>
  )
}
