import { formatNumber, t } from '../../shared/i18n'
import { useLocale } from '../../shared/i18n/use-locale'
import type { DatabaseFailure } from '../../shared/types/ipc'
import type { WebglProblem } from '../../shared/ui/abyss/abyss'
import { selectIsReduced, useMotionStore } from '../../state/motion.store'

const DATABASE_LABELS = {
  unreadable: 'settings.databaseUnreadable',
  backup: 'settings.databaseBackup',
  migration: 'settings.databaseMigration'
} as const satisfies Record<DatabaseFailure['reason'], string>

/** The background rests under every module, so this shows what was seen before it stopped. */
export default function Diagnostics({ databaseFailure }: { databaseFailure: DatabaseFailure | null }) {
  useLocale()
  const engine = useMotionStore((s) => s.engine)
  const detail = useMotionStore((s) => s.engineDetail)
  const fps = useMotionStore((s) => s.fps)
  const isReduced = useMotionStore(selectIsReduced)
  const isReducedBySystem = useMotionStore((s) => s.preference === 'auto' && s.systemReduced)
  const isWebgl = engine === 'webgl'
  const paused = [t('settings.backgroundPaused'), fps !== null && t('settings.backgroundFps', { fps: formatNumber(fps) })]

  return (
    <section aria-labelledby="settings-diagnostics">
      <h3 id="settings-diagnostics">{t('settings.diagnostics')}</h3>
      <dl className="settings-status">
        <div>
          <dt>{t('settings.background')}</dt>
          <dd>
            {isWebgl ? t('settings.webgl') : t('settings.canvas2d')}
            {engine === 'canvas2d' && (
              <small>{t((detail as WebglProblem) === 'lost' ? 'settings.webglLost' : 'settings.webglRefused')}</small>
            )}
            <small>{isReduced ? t('settings.backgroundStill') : paused.filter(Boolean).join(' ')}</small>
          </dd>
        </div>
        <div>
          <dt>{t('settings.motion')}</dt>
          <dd>
            {isReducedBySystem ? t('settings.motionBySystem') : isReduced ? t('settings.motionByYou') : t('settings.motionOn')}
            {isReducedBySystem && <small>{t('settings.motionBySystemHint')}</small>}
          </dd>
        </div>
        <div>
          <dt>{t('settings.database')}</dt>
          <dd>{databaseFailure ? t(DATABASE_LABELS[databaseFailure.reason]) : t('settings.databaseOpen')}</dd>
        </div>
      </dl>
      {isWebgl && (
        <details>
          <summary>{t('settings.technical')}</summary>
          <p className="hint">{t('settings.gpu', { name: detail })}</p>
        </details>
      )}
    </section>
  )
}
