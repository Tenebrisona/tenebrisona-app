import { useEffect, useState } from 'react'
import type { ComponentProps } from 'react'
import { GiGlobe, GiMusicalNotes, GiOldLantern, GiRoundTable, GiWaxSeal } from 'react-icons/gi'
import { saveLocale } from '../../state/locale.store'
import { useMenuStore } from '../../state/menu.store'
import { useUpdateStore } from '../../state/update.store'
import { useShortcutsStore } from '../../state/shortcuts.store'
import { EXTERNAL_LINKS } from '../../shared/external-links'
import { LOCALES, t } from '../../shared/i18n'
import type { Locale } from '../../shared/i18n'
import { useLocale } from '../../shared/i18n/use-locale'
import { keyLabel } from '../../shared/shortcuts'
import type { UpdateState } from '../../shared/types/ipc'
import type { Investigation } from '../../shared/types/investigation.types'
import PlaqueButton from '../../shared/ui/plaque-button/plaque-button'
import TruncationTip from '../../shared/ui/truncation-tip/truncation-tip'
import { useHotkeys } from '../../shared/ui/use-hotkeys'
import VersionModal from './VersionModal'
import type { AppInfo } from './useAppInfo'
import './home.css'

/** Each language by its own name, so that whoever cannot read the other finds it. */
const LANGUAGES: Record<Locale, string> = { 'pt-BR': 'Português', 'en-US': 'English' }

/** What the seal of the version says instead, while there is a new one. */
function updateSeal(update: UpdateState): { text: string; label: string } | null {
  switch (update.status) {
    case 'available': return { text: t('version.update'), label: t('version.updateBadge', { version: update.version }) }
    case 'downloading': return { text: `${update.percent}%`, label: t('version.downloadingBadge', { version: update.version, percent: update.percent }) }
    case 'ready': return { text: t('version.restart'), label: t('version.readyBadge', { version: update.version }) }
    default: return null
  }
}

/** `read` gives the text in the language of the moment. */
type Notice = { read: () => string }

type HomeCornersProps = AppInfo & {
  /** What "Continuar" opens: null when there is none, undefined while it is not known. */
  resume: Pick<Investigation, 'id' | 'title'> | null | undefined
  /** During the opening. */
  isInert: boolean
  /** Resolves to `pending` when a change of an investigator is not saved yet. */
  onContinue: () => Promise<'opened' | 'pending'>
}

/** What the home screen has around the title: the community, the version, the last investigation, the music and the language. */
export default function HomeCorners({
  version, hasMenuMusic, resume, isInert, onContinue
}: HomeCornersProps) {
  const locale = useLocale()
  const isMusicOn = useMenuStore((s) => s.menuMusicEnabled)
  const save = useMenuStore((s) => s.save)
  const { mode, load: loadShortcuts } = useShortcutsStore()
  const [isVersionOpen, setIsVersionOpen] = useState(false)
  const [notice, setNotice] = useState<Notice | null>(null)
  useEffect(() => void loadShortcuts(), [loadShortcuts])
  const { update, follow } = useUpdateStore()
  useEffect(follow, [follow])
  const news = updateSeal(update)

  /** The notice is about the last action only. */
  const attempt = async (action: () => Promise<unknown>, failure: () => string) => {
    setNotice(null)
    try {
      await action()
    } catch (cause) {
      console.error('[Home]', cause)
      setNotice({ read: failure })
    }
  }

  const toggleMusic = () => {
    if (!hasMenuMusic) return
    void attempt(() => save({ menuMusicEnabled: !useMenuStore.getState().menuMusicEnabled }), () => t('home.musicNotSaved'))
  }
  useHotkeys(isInert ? {} : { m: toggleMusic }, mode)

  const resumeNow = (title: string) =>
    attempt(async () => {
      if ((await onContinue()) === 'pending') setNotice({ read: () => t('home.openPending', { title }) })
    }, () => t('home.openFailed', { title }))

  /** The one button for the language always leads to the other one. */
  const nextLocale = LOCALES[(LOCALES.indexOf(locale) + 1) % LOCALES.length]
  const translateLabel = t('home.translate', { language: LANGUAGES[nextLocale] })

  const isMusicMissing = hasMenuMusic === false
  const isMusicPressed = isMusicOn && !isMusicMissing

  return (
    <>
      {notice && <p className="message is-error home-notice" role="alert">{notice.read()}</p>}

      <div className="home-corner is-bottom-left" inert={isInert}>
        {resume && (
          <TruncationTip selector=".home-resume-title">
            <CornerSeal
              id="home-continue"
              icon={<GiOldLantern />}
              title={resume.title}
              onClick={() => void resumeNow(resume.title)}
            >
              <span key={locale} className="home-resume">
                <span className="plaque-label">{t('home.continue')}</span>{' '}
                <span className="home-resume-title">{resume.title}</span>
              </span>
            </CornerSeal>
          </TruncationTip>
        )}
      </div>

      <div className="home-corner is-bottom-right" inert={isInert}>
        <CornerSeal
          id="home-music"
          className={`is-depths ${isMusicPressed ? '' : 'is-off'}`}
          icon={<GiMusicalNotes />}
          aria-label={t('home.musicLabel')}
          aria-pressed={isMusicPressed}
          aria-disabled={isMusicMissing || undefined}
          aria-describedby={isMusicMissing ? 'home-music-missing' : undefined}
          aria-keyshortcuts={isMusicMissing ? undefined : keyLabel('M', mode)}
          onClick={toggleMusic}
          tip={isMusicMissing ? t('home.musicUnavailable') : t('home.musicLabel')}
        >
          <span key={locale} className="plaque-label">{t('home.music')}</span>
        </CornerSeal>
        {isMusicMissing && <span id="home-music-missing" className="visually-hidden">{t('home.musicUnavailable')}</span>}
        <CornerSeal
          id="home-translate"
          className="is-astral"
          icon={<GiGlobe />}
          aria-label={translateLabel}
          onClick={() => void attempt(() => saveLocale(nextLocale), () => t('home.languageNotSaved'))}
        >
          <span key={locale} className="plaque-label" lang={nextLocale}>{LANGUAGES[nextLocale]}</span>
        </CornerSeal>
      </div>

      <div className="home-corner is-top-right" inert={isInert}>
        <CornerSeal
          id="home-community"
          icon={<GiRoundTable />}
          aria-label={t('home.communityLabel')}
          onClick={() => void attempt(() => window.api.openExternalUrl(EXTERNAL_LINKS.community), () => t('home.communityFailed'))}
        >
          <span key={locale} className="plaque-label">{t('home.community')}</span>
        </CornerSeal>
        {version && (
          <CornerSeal
            id="home-version"
            className={news ? 'has-update' : ''}
            icon={<GiWaxSeal />}
            aria-label={news?.label ?? t('version.badge', { version: version.version })}
            aria-haspopup="dialog"
            onClick={() => setIsVersionOpen(true)}
          >
            {news
              ? <span className="plaque-label">{news.text}</span>
              : <span className="home-version numeric">v{version.version}</span>}
          </CornerSeal>
        )}
      </div>

      {version && isVersionOpen && <VersionModal info={version} onClose={() => setIsVersionOpen(false)} />}
    </>
  )
}

type CornerSealProps = Omit<ComponentProps<typeof PlaqueButton>, 'after'> & {
  /** What it does, when the label does not say it all. */
  tip?: string
}

function CornerSeal({ tip, className = '', ...button }: CornerSealProps) {
  return (
    <PlaqueButton
      className={`home-seal ${className}`}
      after={tip && <span className="home-tip" aria-hidden="true">{tip}</span>}
      {...button}
    />
  )
}
