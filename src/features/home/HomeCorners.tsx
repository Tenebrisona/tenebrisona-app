import { useEffect, useState } from 'react'
import type { ComponentProps, ReactNode } from 'react'
import { GiMagnifyingGlass, GiMusicalNotes, GiOldLantern, GiQuillInk, GiWaxSeal } from 'react-icons/gi'
import { saveLocale } from '../../state/locale.store'
import { useMenuStore } from '../../state/menu.store'
import { useShortcutsStore } from '../../state/shortcuts.store'
import { LOCALES, t } from '../../shared/i18n'
import type { Locale } from '../../shared/i18n'
import { useLocale } from '../../shared/i18n/use-locale'
import { keyLabel } from '../../shared/shortcuts'
import type { Investigation } from '../../shared/types/investigation.types'
import KeyCap from '../../shared/ui/keeper-console/key-cap'
import TruncationTip from '../../shared/ui/truncation-tip/truncation-tip'
import { useHotkeys } from '../../shared/ui/use-hotkeys'
import VersionModal from './VersionModal'
import type { AppInfo } from './useAppInfo'
import './home.css'

/** Each language by its own name, so that whoever cannot read the other finds it. */
const LANGUAGES: Record<Locale, string> = { 'pt-BR': 'Português', 'en-US': 'English' }

/** `read` gives the text in the language of the moment. */
type Notice = { read: () => string }

type HomeCornersProps = AppInfo & {
  /** What "Continuar" opens: null when there is none, undefined while it is not known. */
  resume: Pick<Investigation, 'id' | 'title'> | null | undefined
  /** During the opening. */
  isInert: boolean
  /** Resolves to `pending` when a change of an investigator is not saved yet. */
  onContinue: () => Promise<'opened' | 'pending'>
  onOpenInvestigations: () => void
  onOpenCredits: () => void
}

/** What the home screen has around the title: the version, the last investigation, the music, the credits and the language. */
export default function HomeCorners({
  version, hasMenuMusic, resume, isInert, onContinue, onOpenInvestigations, onOpenCredits
}: HomeCornersProps) {
  const locale = useLocale()
  const isMusicOn = useMenuStore((s) => s.menuMusicEnabled)
  const save = useMenuStore((s) => s.save)
  const { mode, load: loadShortcuts } = useShortcutsStore()
  const [isVersionOpen, setIsVersionOpen] = useState(false)
  const [notice, setNotice] = useState<Notice | null>(null)
  useEffect(() => void loadShortcuts(), [loadShortcuts])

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

  const isMusicMissing = hasMenuMusic === false
  const isMusicPressed = isMusicOn && !isMusicMissing

  return (
    <>
      {notice && <p className="message is-error home-notice" role="alert">{notice.read()}</p>}

      <div className="home-corner is-bottom-left" inert={isInert}>
        {resume === null && (
          <CornerKey id="home-ready" className="home-resume" icon={<GiMagnifyingGlass />} onClick={onOpenInvestigations}>
            <span className="home-key-label">{t('home.ready')}</span>
          </CornerKey>
        )}
        {resume && (
          <TruncationTip selector=".home-resume-title">
            <CornerKey
              id="home-continue"
              className="home-resume"
              icon={<GiOldLantern />}
              title={resume.title}
              onClick={() => void resumeNow(resume.title)}
            >
              <span className="home-resume-text">
                <span className="home-key-label">{t('home.continue')}</span>{' '}
                <span className="home-resume-title">{resume.title}</span>
              </span>
            </CornerKey>
          </TruncationTip>
        )}
      </div>

      <div className="home-corner is-bottom-right" inert={isInert}>
        <div className="home-tools">
          <CornerKey
            id="home-music"
            className={isMusicPressed ? '' : 'is-off'}
            icon={<GiMusicalNotes />}
            aria-label={t('home.musicLabel')}
            aria-pressed={isMusicPressed}
            aria-disabled={isMusicMissing || undefined}
            aria-describedby={isMusicMissing ? 'home-music-missing' : undefined}
            aria-keyshortcuts={isMusicMissing ? undefined : keyLabel('M', mode)}
            onClick={toggleMusic}
            tip={isMusicMissing ? t('home.musicUnavailable') : t('home.musicLabel')}
            isTipNeeded={isMusicMissing}
          >
            <span className="home-key-label home-tool-label">{t('home.music')}</span>
          </CornerKey>
          {isMusicMissing && <span id="home-music-missing" className="visually-hidden">{t('home.musicUnavailable')}</span>}
          <CornerKey id="home-credits" icon={<GiQuillInk />} aria-label={t('home.credits')} tip={t('home.credits')} onClick={onOpenCredits}>
            <span className="home-key-label home-tool-label">{t('home.credits')}</span>
          </CornerKey>
        </div>
        <div className="home-languages" role="group" aria-label={t('home.language')}>
          {LOCALES.map((item) => (
            <CornerKey
              key={item}
              id={`home-language-${item}`}
              lang={item}
              aria-pressed={item === locale}
              onClick={() => {
                if (item !== locale) void attempt(() => saveLocale(item), () => t('home.languageNotSaved'))
              }}
            >
              <span className="home-key-label">{LANGUAGES[item]}</span>
            </CornerKey>
          ))}
        </div>
      </div>

      <div className="home-corner is-top-right" inert={isInert}>
        {version && (
          <CornerKey
            id="home-version"
            icon={<GiWaxSeal />}
            aria-label={t('version.badge', { version: version.version })}
            aria-haspopup="dialog"
            onClick={() => setIsVersionOpen(true)}
          >
            <span className="home-version numeric">v{version.version}</span>
          </CornerKey>
        )}
      </div>

      {version && isVersionOpen && <VersionModal info={version} onClose={() => setIsVersionOpen(false)} />}
    </>
  )
}

type CornerKeyProps = Omit<ComponentProps<'button'>, 'type'> & {
  icon?: ReactNode
  /** The whole name, while the window has no room for the label. */
  tip?: string
  /** With the label in sight too. */
  isTipNeeded?: boolean
}

function CornerKey({ icon, tip, isTipNeeded, className = '', children, ...button }: CornerKeyProps) {
  return (
    <button type="button" className={`key-button home-key ${className}`} data-ui-sound="small" {...button}>
      <KeyCap>
        {icon && <span className="home-key-icon" aria-hidden="true">{icon}</span>}
        {children}
      </KeyCap>
      {tip && <span className={`home-tip ${isTipNeeded ? 'is-needed' : ''}`} aria-hidden="true">{tip}</span>}
    </button>
  )
}
