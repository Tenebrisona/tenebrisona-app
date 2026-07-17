import { useLayoutEffect, useRef, useState } from 'react'
import { PiArrowSquareOutBold } from 'react-icons/pi'
import { EXTERNAL_LINKS } from '../../shared/external-links'
import { t } from '../../shared/i18n'
import { useLocale } from '../../shared/i18n/use-locale'
import { useAudioStore } from '../../state/audio.store'
import { useNativeSoundsStore } from '../../state/native-sounds.store'
import { creditsInUse } from './credits-in-use'

type CreditsSettingsProps = {
  /** Opened by "Créditos e atalhos": the focus starts here. */
  isFocused: boolean
}

export default function CreditsSettings({ isFocused }: CreditsSettingsProps) {
  useLocale()
  const headingRef = useRef<HTMLHeadingElement>(null)
  const configs = useNativeSoundsStore((s) => s.configs)
  const assets = useAudioStore((s) => s.assets)
  const [failedLink, setFailedLink] = useState(false)
  const { packs, hasUncredited, hasSynthetic } = creditsInUse(configs, assets)

  // Before the panel of the module takes the focus
  useLayoutEffect(() => {
    if (!isFocused) return
    headingRef.current?.focus({ preventScroll: true })
    headingRef.current?.scrollIntoView({ block: 'start' })
  }, [isFocused])

  const open = (link: keyof typeof EXTERNAL_LINKS) => {
    setFailedLink(false)
    window.api.openExternalUrl(EXTERNAL_LINKS[link]).catch((cause: unknown) => {
      console.error('[Credits]', cause)
      setFailedLink(true)
    })
  }
  const link = (name: keyof typeof EXTERNAL_LINKS, text: string) => (
    <button type="button" className="is-quiet" onClick={() => open(name)}>
      <PiArrowSquareOutBold aria-hidden="true" />
      {text}
    </button>
  )

  return (
    <section className="settings-credits" aria-labelledby="settings-credits">
      <h3 id="settings-credits" ref={headingRef} tabIndex={-1}>{t('credits.title')}</h3>
      {failedLink && <p className="message is-error" role="alert">{t('credits.openFailed')}</p>}
      <dl>
        <div>
          <dt>{t('credits.music')}</dt>
          <dd>
            <cite>Call of Cthulhu</cite>
            <ul>
              <li>{t('credits.musicArtist')}: Terra Fantasy</li>
              <li>{t('credits.musicAuthor')}: Steven Settinger</li>
              <li>{t('credits.musicLabel')}: <span className="numeric">2317916 Records DK</span></li>
            </ul>
            <button type="button" onClick={() => open('menuMusic')}>
              <PiArrowSquareOutBold aria-hidden="true" />
              {t('credits.listen')}
            </button>
          </dd>
        </div>
        <div>
          <dt>{t('credits.effects')}</dt>
          <dd>
            {packs.length === 0 && !hasUncredited && <p>{t('credits.effectsSynthetic')}</p>}
            {packs.map(({ name, authors }) => (
              <div key={name}>
                {name}
                <ul>{authors.map(({ author, license }) => <li key={`${author} ${license}`}>{t('credits.effectsBy', { author, license })}</li>)}</ul>
              </div>
            ))}
            {hasUncredited && <p>{t('credits.effectsOwn')}</p>}
            {(packs.length > 0 || hasUncredited) && hasSynthetic && <p>{t('credits.effectsMixed')}</p>}
          </dd>
        </div>
        <div>
          <dt>{t('credits.icons')}</dt>
          <dd>
            <p>{t('credits.gameIcons')}</p>
            <p>{t('credits.phosphor')}</p>
            <div className="settings-links">
              {link('gameIcons', t('credits.site'))}
              {link('gameIconsLicense', t('credits.license'))}
              {link('phosphorIcons', t('credits.phosphorSite'))}
            </div>
          </dd>
        </div>
        <div>
          <dt>{t('credits.fonts')}</dt>
          <dd>
            <p>{t('credits.openFonts')}</p>
            <p>{t('credits.titleFont')}</p>
            <div className="settings-links">{link('fontsLicense', t('credits.fontsLicense'))}</div>
          </dd>
        </div>
        <div>
          <dt>{t('credits.technology')}</dt>
          <dd>{t('credits.technologyList')}</dd>
        </div>
      </dl>
    </section>
  )
}
