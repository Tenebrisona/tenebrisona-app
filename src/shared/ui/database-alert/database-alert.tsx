import { useId, useState } from 'react'
import { PiCaretDownBold, PiCaretUpBold, PiWarningFill } from 'react-icons/pi'
import type { DatabaseFailure } from '../../types/ipc'
import { t } from '../../i18n'
import { useLocale } from '../../i18n/use-locale'
import './database-alert.css'

const EXPLANATIONS = {
  unreadable: 'system.dbUnreadable',
  backup: 'system.dbBackupFailed',
  migration: 'system.dbMigrationFailed'
} as const satisfies Record<DatabaseFailure['reason'], string>

/** Always another text, or a second failure would not be announced. */
const TITLES = {
  none: 'system.dbNotOpened',
  running: 'system.dbOpening',
  failed: 'system.dbStillClosed'
} as const

type DatabaseAlertProps = {
  failure: DatabaseFailure
  /** Without a choice of the user: the instructions fit in the main menu, but would squeeze a module. */
  isOpenByDefault: boolean
  /** Resolves after the new attempt; if it worked, the alert is gone. */
  onRetry: () => Promise<void>
}

/** Takes its own strip of the window, so that it never covers what is below. */
export default function DatabaseAlert({ failure, isOpenByDefault, onRetry }: DatabaseAlertProps) {
  useLocale()
  const bodyId = useId()
  const [choice, setChoice] = useState<boolean | null>(null)
  const [attempt, setAttempt] = useState<keyof typeof TITLES>('none')
  const isOpen = choice ?? isOpenByDefault

  const retry = async () => {
    if (attempt === 'running') return
    setAttempt('running')
    await onRetry()
    setAttempt('failed')
  }

  return (
    <section className="database-alert" aria-label={t('system.dbAlert')}>
      <div className="database-alert-line">
        <PiWarningFill aria-hidden="true" />
        <p role="alert">
          <strong>{t(TITLES[attempt])}</strong> {t('system.dbNothingSaved')}
        </p>
        <button type="button" className="database-alert-retry" aria-disabled={attempt === 'running'} onClick={() => void retry()}>
          {t(attempt === 'running' ? 'system.dbTrying' : 'system.dbRetry')}
        </button>
        <button type="button" className="is-quiet" aria-expanded={isOpen} aria-controls={bodyId} onClick={() => setChoice(!isOpen)}>
          {isOpen ? <PiCaretUpBold aria-hidden="true" /> : <PiCaretDownBold aria-hidden="true" />}
          {t('system.dbWhatToDo')}
        </button>
      </div>
      <div id={bodyId} className="database-alert-body" hidden={!isOpen}>
        <p>{t(EXPLANATIONS[failure.reason])}</p>
        <details>
          <summary>{t('system.dbDetails')}</summary>
          <dl>
            <dt>{t('system.dbFile')}</dt>
            <dd>{failure.path}</dd>
            {failure.backup && (
              <>
                <dt>{t('system.dbBackup')}</dt>
                <dd>{failure.backup}</dd>
              </>
            )}
            <dt>{t('system.dbError')}</dt>
            <dd>{failure.detail}</dd>
          </dl>
        </details>
      </div>
    </section>
  )
}
