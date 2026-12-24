import { useState } from 'react'
import { LOCALES, t } from '../../shared/i18n'
import type { Locale } from '../../shared/i18n'
import { useLocale } from '../../shared/i18n/use-locale'
import { saveLocale } from '../../state/locale.store'

/** Each one by its own name. */
const NAMES: Record<Locale, string> = { 'pt-BR': 'Português (Brasil)', 'en-US': 'English' }

export default function LanguageSettings() {
  const locale = useLocale()
  const [failed, setFailed] = useState(false)

  const change = (next: Locale) => {
    setFailed(false)
    saveLocale(next).catch((cause: unknown) => {
      console.error('[Settings]', cause)
      setFailed(true)
    })
  }

  return (
    <section aria-labelledby="settings-language">
      <h3 id="settings-language">{t('settings.language')}</h3>
      <div className="segments" role="group" aria-labelledby="settings-language">
        {LOCALES.map((item) => (
          <button key={item} type="button" data-ui-sound="small" lang={item} aria-pressed={item === locale} onClick={() => change(item)}>{NAMES[item]}</button>
        ))}
      </div>
      {failed && <p className="message is-error" role="alert">{t('settings.choiceNotSaved')}</p>}
    </section>
  )
}
