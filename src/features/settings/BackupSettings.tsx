import { useState } from 'react'
import { formatDate, t } from '../../shared/i18n'
import { useLocale } from '../../shared/i18n/use-locale'
import type { BackupCopy, BackupStatus } from '../../shared/types/backup.types'
import RestoreModal from './RestoreModal'
import type { KnownBackups } from './useBackupStatus'

const REASONS = {
  daily: 'backup.reason_daily',
  manual: 'backup.reason_manual',
  delete: 'backup.reason_delete',
  restore: 'backup.reason_restore'
} as const satisfies Record<BackupCopy['reason'], string>
/** The others wait behind a button: with every kind of copy, the list can have dozens. */
const FIRST_COPIES = 4

type Notice = { text: 'backup.made' } | { error: 'backup.notMade' | 'backup.mirrorNotChanged' | 'settings.folderNotOpened' }

const dateOf = ({ madeAt }: BackupCopy) => formatDate(new Date(madeAt), { dateStyle: 'medium', timeStyle: 'short' })

type BackupSettingsProps = {
  status: KnownBackups
  onStatus: (status: BackupStatus) => void
}

export default function BackupSettings({ status, onStatus }: BackupSettingsProps) {
  useLocale()
  const [notice, setNotice] = useState<Notice | null>(null)
  const [isMaking, setIsMaking] = useState(false)
  const [isWhole, setIsWhole] = useState(false)
  /** `file` asks for one in the computer. */
  const [chosen, setChosen] = useState<BackupCopy | 'file' | null>(null)

  const run = async (action: () => Promise<BackupStatus | null | void>, error: Extract<Notice, { error: string }>['error'], done: Notice | null = null) => {
    setNotice(null)
    try {
      const next = await action()
      if (next) onStatus(next)
      setNotice(done)
    } catch (cause) {
      console.error('[Settings]', cause)
      setNotice({ error })
    }
  }
  const make = async () => {
    if (isMaking) return
    setIsMaking(true)
    await run(window.api.createBackup, 'backup.notMade', { text: 'backup.made' })
    setIsMaking(false)
  }

  const known = status === 'failed' ? null : status
  const copies = known?.copies ?? []
  return (
    <section aria-labelledby="settings-backup">
      <h3 id="settings-backup">{t('backup.title')}</h3>
      <p className="hint">{t('backup.hint')}</p>
      {status === 'failed' && <p className="message is-error" role="alert">{t('backup.loadFailed')}</p>}
      {known?.hasFailed && <p className="message is-error" role="alert">{t('backup.failed')}</p>}
      {known && <p className="numeric">{copies.length > 0 ? t('backup.last', { date: dateOf(copies[0]) }) : t('backup.none')}</p>}
      <div className="settings-actions">
        <button type="button" aria-disabled={isMaking} onClick={() => void make()}>{t(isMaking ? 'backup.making' : 'backup.makeNow')}</button>
        <button type="button" onClick={() => setChosen('file')}>{t('backup.restoreFile')}</button>
        <button type="button" onClick={() => void run(window.api.openBackupFolder, 'settings.folderNotOpened')}>{t('backup.openFolder')}</button>
      </div>
      <p className="message is-success" role="status">{notice && 'text' in notice && t(notice.text)}</p>
      {notice && 'error' in notice && <p className="message is-error" role="alert">{t(notice.error)}</p>}
      {copies.length > 0 && (
        <ul className="settings-backups">
          {(isWhole ? copies : copies.slice(0, FIRST_COPIES)).map((copy) => (
            <li key={copy.name}>
              <span className="numeric">
                {dateOf(copy)}
                <small>{t(REASONS[copy.reason])}</small>
              </span>
              <button
                type="button"
                aria-label={t('backup.restoreOf', { date: dateOf(copy), reason: t(REASONS[copy.reason]) })}
                onClick={() => setChosen(copy)}
              >
                {t('backup.restore')}
              </button>
            </li>
          ))}
        </ul>
      )}
      {copies.length > FIRST_COPIES && !isWhole && (
        <button type="button" className="is-quiet numeric" onClick={() => setIsWhole(true)}>{t('backup.olderCopies', { count: copies.length })}</button>
      )}
      {known && (
        <div className="settings-mirror">
          <h4>{t('backup.mirror')}</h4>
          <p className="hint">{t(known.mirror ? 'backup.mirrorWhere' : 'backup.mirrorNone')}</p>
          {known.mirror && <p className="settings-path">{known.mirror}</p>}
          <p className="hint">{t('backup.mirrorPrivate')}</p>
          {known.hasMirrorFailed && <p className="message is-error" role="alert">{t('backup.mirrorFailed')}</p>}
          <div className="settings-actions">
            <button type="button" onClick={() => void run(window.api.chooseBackupMirror, 'backup.mirrorNotChanged')}>
              {t(known.mirror ? 'backup.mirrorChange' : 'backup.mirrorChoose')}
            </button>
            {known.mirror && (
              <button type="button" onClick={() => void run(window.api.removeBackupMirror, 'backup.mirrorNotChanged')}>{t('backup.mirrorStop')}</button>
            )}
          </div>
        </div>
      )}
      {chosen && (
        <RestoreModal name={chosen === 'file' ? null : chosen.name} date={chosen === 'file' ? null : dateOf(chosen)} onClose={() => setChosen(null)} />
      )}
    </section>
  )
}
