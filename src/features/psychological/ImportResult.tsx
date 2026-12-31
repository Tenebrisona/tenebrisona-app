import { PiXBold } from 'react-icons/pi'
import { t, tn } from '../../shared/i18n'
import { useLocale } from '../../shared/i18n/use-locale'
import { useStingerImportStore } from './stinger-import.store'
import type { ImportPlace } from './stinger-import.store'

/** More than this, and the reasons are no longer read. */
const SHOWN_PROBLEMS = 4

/** How the import of the files of one list goes, and how it ended. `focusBack` runs when the errors are closed. */
export default function ImportResult({ place, focusBack }: { place: ImportPlace; focusBack: () => void }) {
  useLocale()
  const { progress, report, dismiss } = useStingerImportStore()
  const here = progress?.place === place ? progress : null
  const result = report?.place === place ? report : null
  const isMusic = place.startsWith('music:')
  return (
    <>
      {/* Always in the page, or a screen reader misses the first message */}
      <p className="hint numeric stinger-status" role="status">
        {here && t('psychological.importing', { current: here.current, total: here.total })}
        {result && result.added > 0 && `${tn(isMusic ? 'psychological.musicAdded' : 'psychological.added', result.added)} `}
        {result && result.repeated > 0 && tn('psychological.repeated', result.repeated)}
      </p>
      {result && result.problems.length > 0 && (
        <div className="message is-error stinger-errors" role="alert">
          <ul>
            {result.problems.slice(0, SHOWN_PROBLEMS).map((problem) => <li key={problem}>{problem}</li>)}
            {result.problems.length > SHOWN_PROBLEMS && <li>{tn('psychological.moreProblems', result.problems.length - SHOWN_PROBLEMS)}</li>}
          </ul>
          <button
            type="button"
            className="is-quiet is-icon"
            aria-label={t('library.closeNotice')}
            onClick={() => {
              dismiss()
              focusBack()
            }}
          >
            <PiXBold aria-hidden="true" />
          </button>
        </div>
      )}
    </>
  )
}
