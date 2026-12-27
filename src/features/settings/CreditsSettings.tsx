import { useState } from 'react'
import { PiArrowSquareOutBold } from 'react-icons/pi'
import { EXTERNAL_LINKS } from '../../shared/external-links'
import { t } from '../../shared/i18n'
import { useLocale } from '../../shared/i18n/use-locale'
import { needsAttribution } from '../../shared/sound-sources'
import { useAudioStore } from '../../state/audio.store'
import { useNativeSoundsStore } from '../../state/native-sounds.store'
import { creditsInUse } from './credits-in-use'

export default function CreditsSettings() {
  useLocale()
  const configs = useNativeSoundsStore((s) => s.configs)
  const recordings = useNativeSoundsStore((s) => s.recordings)
  const appStingers = useNativeSoundsStore((s) => s.appStingers)
  const assets = useAudioStore((s) => s.assets)
  const [failedLink, setFailedLink] = useState(false)
  const { packs, recorded, hasUncredited, hasSynthetic } = creditsInUse(configs, assets, recordings, appStingers)
  const attributed = recorded.filter(needsAttribution)
  const others = recorded.filter((source) => !needsAttribution(source))
  const hasFiles = recorded.length > 0 || packs.length > 0

  const openUrl = (url: string) => {
    setFailedLink(false)
    window.api.openExternalUrl(url).catch((cause: unknown) => {
      console.error('[Credits]', cause)
      setFailedLink(true)
    })
  }
  const open = (link: keyof typeof EXTERNAL_LINKS) => openUrl(EXTERNAL_LINKS[link])
  const link = (name: keyof typeof EXTERNAL_LINKS, text: string) => (
    <button type="button" className="is-quiet" onClick={() => open(name)}>
      <PiArrowSquareOutBold aria-hidden="true" />
      {text}
    </button>
  )

  return (
    <section className="settings-credits" aria-labelledby="settings-credits">
      <h3 id="settings-credits">{t('credits.title')}</h3>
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
            {link('menuMusicChannel', 'youtube.com/@terrafantasy')}
          </dd>
        </div>
        <div>
          <dt>{t('credits.effects')}</dt>
          <dd>
            {!hasFiles && !hasUncredited && <p>{t('credits.effectsSynthetic')}</p>}
            {recorded.length > 0 && (
              <div>
                {t('credits.effectsRecorded')}
                {attributed.length > 0 && (
                  <>
                    <ul>
                      {attributed.map(({ title, author, license, url }) => (
                        <li key={url}>
                          <button type="button" className="is-quiet credit-source" onClick={() => openUrl(url)}>
                            <PiArrowSquareOutBold aria-hidden="true" />
                            <span>{title} · {t('credits.effectsBy', { author, license })}</span>
                          </button>
                        </li>
                      ))}
                    </ul>
                    <p>{t('credits.effectsChanged')}</p>
                    <div className="settings-links">
                      {link('gameIconsLicense', t('credits.license'))}
                      {link('ccBy4', t('credits.licenseBy4'))}
                    </div>
                  </>
                )}
                <ul>
                  {[...new Set(others.map(({ license }) => license))].map((license) => (
                    <li key={license}>{license}: {[...new Set(others.filter((source) => source.license === license).map(({ author }) => author))].join(', ')}</li>
                  ))}
                </ul>
              </div>
            )}
            {packs.map(({ name, authors }) => (
              <div key={name}>
                {name}
                <ul>{authors.map(({ author, license }) => <li key={`${author} ${license}`}>{t('credits.effectsBy', { author, license })}</li>)}</ul>
              </div>
            ))}
            {hasUncredited && <p>{t('credits.effectsOwn')}</p>}
            {(hasFiles || hasUncredited) && hasSynthetic && <p>{t('credits.effectsMixed')}</p>}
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
