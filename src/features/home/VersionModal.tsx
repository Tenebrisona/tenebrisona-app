import { useState } from 'react'
import { useMotionStore } from '../../state/motion.store'
import { EXTERNAL_LINKS } from '../../shared/external-links'
import { formatDate, t } from '../../shared/i18n'
import { useLocale } from '../../shared/i18n/use-locale'
import type { AppVersionInfo, UpdateCheckResult } from '../../shared/types/ipc'
import Modal from '../../shared/ui/modal/modal'

const SYSTEMS: Record<string, string> = { win32: 'Windows', darwin: 'macOS', linux: 'Linux' }

const dateOf = (day: string) => formatDate(new Date(`${day}T00:00:00`), { dateStyle: 'long' })

function answerOf(result: UpdateCheckResult): string {
  if (result.status === 'update_available') return t('version.available', { version: result.version })
  return result.status === 'up_to_date' ? t('version.upToDate') : t('version.unavailable')
}

export default function VersionModal({ info, onClose }: { info: AppVersionInfo; onClose: () => void }) {
  const locale = useLocale()
  const engine = useMotionStore((s) => s.engine)
  const gpu = useMotionStore((s) => s.engineDetail)
  const [check, setCheck] = useState<UpdateCheckResult | 'running' | null>(null)
  const [hasLinkFailed, setHasLinkFailed] = useState(false)

  const verify = async () => {
    if (check === 'running') return
    setHasLinkFailed(false)
    setCheck('running')
    setCheck(await window.api.checkUpdates().catch((cause: unknown) => {
      console.error('[Version]', cause)
      return { status: 'offline_or_unavailable' } as const
    }))
  }

  const openReleases = () => {
    setHasLinkFailed(false)
    window.api.openExternalUrl(EXTERNAL_LINKS.releases).catch((cause: unknown) => {
      console.error('[Version]', cause)
      setHasLinkFailed(true)
    })
  }

  const sections = info.changelog[locale]

  return (
    <Modal title={t('version.title')} onClose={onClose}>
      <div className="version-details">
        <p>{t('version.current', { version: info.version })} {info.channel === 'development' && t('version.development')}</p>
        <div className="version-check">
          <button type="button" data-ui-sound="small" aria-disabled={check === 'running'} onClick={() => void verify()}>
            {check === 'running' ? t('version.checking') : t('version.check')}
          </button>
          {/* Always there, so screen readers hear the answer when it arrives */}
          <p role="status">{check !== null && check !== 'running' && answerOf(check)}</p>
        </div>
        {check !== null && check !== 'running' && check.status === 'update_available' && (
          <button type="button" data-ui-sound="small" className="is-primary version-releases" onClick={openReleases}>{t('version.openReleases')}</button>
        )}
        {hasLinkFailed && <p className="message is-error" role="alert">{t('version.openFailed')}</p>}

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
