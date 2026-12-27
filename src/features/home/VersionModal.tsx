import { useState } from 'react'
import { useUpdateStore } from '../../state/update.store'
import { useMotionStore } from '../../state/motion.store'
import { EXTERNAL_LINKS } from '../../shared/external-links'
import { formatDate, t } from '../../shared/i18n'
import { useLocale } from '../../shared/i18n/use-locale'
import type { AppVersionInfo, UpdateState } from '../../shared/types/ipc'
import Modal from '../../shared/ui/modal/modal'

const SYSTEMS: Record<string, string> = { win32: 'Windows', darwin: 'macOS', linux: 'Linux' }

const dateOf = (day: string) => formatDate(new Date(`${day}T00:00:00`), { dateStyle: 'long' })

function answerOf(update: UpdateState): string {
  switch (update.status) {
    case 'available': return t('version.available', { version: update.version })
    case 'downloading': return t('version.downloading', { version: update.version })
    case 'ready': return t('version.ready', { version: update.version })
    case 'up_to_date': return t('version.upToDate')
    case 'offline_or_unavailable': return t('version.unavailable')
    default: return ''
  }
}

export default function VersionModal({ info, onClose }: { info: AppVersionInfo; onClose: () => void }) {
  const locale = useLocale()
  const engine = useMotionStore((s) => s.engine)
  const gpu = useMotionStore((s) => s.engineDetail)
  const update = useUpdateStore((s) => s.update)
  const [failure, setFailure] = useState<'version.unavailable' | 'version.openFailed' | 'version.installFailed' | null>(null)

  const attempt = (action: () => Promise<unknown>, message: NonNullable<typeof failure>) => {
    setFailure(null)
    action().catch((cause: unknown) => {
      console.error('[Version]', cause)
      setFailure(message)
    })
  }
  const openReleases = () => attempt(() => window.api.openExternalUrl(EXTERNAL_LINKS.releases), 'version.openFailed')
  const isChecking = update.status === 'checking'

  const sections = info.changelog[locale]

  return (
    <Modal title={t('version.title')} onClose={onClose}>
      <div className="version-details">
        <p>{t('version.current', { version: info.version })} {info.channel === 'development' && t('version.development')}</p>
        <div className="version-check">
          {update.status !== 'available' && update.status !== 'downloading' && update.status !== 'ready' && (
            <button
              type="button"
              data-ui-sound="small"
              aria-disabled={isChecking}
              onClick={() => { if (!isChecking) attempt(window.api.checkUpdates, 'version.unavailable') }}
            >
              {isChecking ? t('version.checking') : t('version.check')}
            </button>
          )}
          {/* Always there, so screen readers hear the answer when it arrives */}
          <p role="status">{answerOf(update)}</p>
        </div>
        {update.status === 'available' && (
          <>
            {update.hasFailed && <p className="message is-error" role="alert">{t('version.downloadFailed')}</p>}
            <div className="version-update">
              {update.canInstall && (
                <button type="button" data-ui-sound="small" className="is-primary" onClick={() => attempt(window.api.downloadUpdate, 'version.unavailable')}>
                  {t('version.download')}
                </button>
              )}
              <button type="button" data-ui-sound="small" className={update.canInstall ? '' : 'is-primary'} onClick={openReleases}>
                {update.canInstall && !update.hasFailed ? t('version.whatChanges') : t('version.openReleases')}
              </button>
            </div>
            <p className="hint">{update.canInstall ? t('version.downloadHint') : t('version.byHand')}</p>
          </>
        )}
        {update.status === 'downloading' && (
          <div className="version-update">
            <progress max={100} value={update.percent} aria-label={t('version.downloading', { version: update.version })} />
            <span className="numeric">{update.percent}%</span>
          </div>
        )}
        {update.status === 'ready' && (
          <div className="version-update">
            <button type="button" data-ui-sound="small" className="is-primary" onClick={() => attempt(window.api.installUpdate, 'version.installFailed')}>
              {t('version.installNow')}
            </button>
          </div>
        )}
        {failure && <p className="message is-error" role="alert">{t(failure)}</p>}

        <h4>{t('version.news')}</h4>
        {sections.length === 0 && <p>{t('version.noNews')}</p>}
        {sections.map(({ version, date, groups }) => (
          <section key={version} className="version-section">
            <h5>
              <span className="numeric">{t('version.section', { version })}</span>
              {date && <span className="hint">, {dateOf(date)}</span>}
            </h5>
            {groups.map(({ title, items }) => (
              <div key={title}>
                <h6>{title}</h6>
                <ul>{items.map((item) => <li key={item}>{item}</li>)}</ul>
              </div>
            ))}
          </section>
        ))}

        <h4>{t('version.technical')}</h4>
        <dl>
          <div><dt>Electron</dt><dd className="numeric">{info.electron}</dd></div>
          <div><dt>Chromium</dt><dd className="numeric">{info.chrome}</dd></div>
          <div><dt>{t('version.system')}</dt><dd>{SYSTEMS[info.platform] ?? info.platform}</dd></div>
          <div>
            <dt>{t('version.graphics')}</dt>
            <dd>{engine === 'webgl' ? `${t('version.webgl')}: ${gpu}` : t('version.canvas2d')}</dd>
          </div>
        </dl>
      </div>
      <div className="actions">
        <button type="button" data-ui-sound="small" onClick={onClose}>{t('common.close')}</button>
      </div>
    </Modal>
  )
}
