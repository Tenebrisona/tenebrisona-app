import { useRef } from 'react'
import { PiWarningFill } from 'react-icons/pi'
import type { FileProblem } from '../../audio/NativeSounds'
import { t } from '../../shared/i18n'
import { useLocale } from '../../shared/i18n/use-locale'
import type { Asset } from '../../shared/types/investigation.types'
import type { FileActions } from './file-actions'

type FileProblemNoteProps = {
  problem: FileProblem
  text: string
  asset: Asset | undefined
  fileActions: FileActions
}

/** What is wrong with a file, and the button that fixes it. Its place is inside the row of the sound. */
export default function FileProblemNote({ problem, text, asset, fileActions: { onEdit, onRelink, isRelinking } }: FileProblemNoteProps) {
  useLocale()
  const note = useRef<HTMLDivElement>(null)

  const relink = async (missing: Asset) => {
    const row = note.current?.closest('li')
    await onRelink(missing)
    // The button goes away with the problem, and the focus stays on the sound
    requestAnimationFrame(() => {
      if (document.activeElement === document.body) row?.querySelector('button')?.focus()
    })
  }

  return (
    <div ref={note} className="message is-warning native-problem">
      <PiWarningFill aria-hidden="true" />
      <p role="status">{text}</p>
      {asset && problem === 'missing' && (
        <button type="button" aria-disabled={isRelinking} aria-label={t('library.findFileOf', { title: asset.title })} onClick={() => !isRelinking && void relink(asset)}>
          {t('library.findFile')}
        </button>
      )}
      {asset && problem === 'too_long' && (
        <button type="button" aria-label={t('nativeSounds.cutFileOf', { title: asset.title })} onClick={() => onEdit(asset)}>{t('nativeSounds.cutFile')}</button>
      )}
    </div>
  )
}
