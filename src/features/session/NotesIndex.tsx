import type { NotesSection } from '../investigations/notes-text'
import { t } from '../../shared/i18n'
import { useLocale } from '../../shared/i18n/use-locale'

type NotesIndexProps = {
  sections: NotesSection[]
  onOpen: (section: NotesSection) => void
}

/** NotesIndex — one button for each title of the dossier, in one line. Nothing without titles. */
export default function NotesIndex({ sections, onOpen }: NotesIndexProps) {
  useLocale()
  const titled = sections.filter(({ title }) => title !== null)
  if (titled.length === 0) return null

  return (
    <nav className="notes-index" aria-label={t('dossier.sections')}>
      {titled.map((section) => (
        <button key={section.start} type="button" onClick={() => onOpen(section)}>{section.title}</button>
      ))}
    </nav>
  )
}
