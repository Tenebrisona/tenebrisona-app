import { useState } from 'react'
import { t } from '../../shared/i18n'
import { useLocale } from '../../shared/i18n/use-locale'
import { useMenuStore } from '../../state/menu.store'
import Check from './Check'

export default function UpdateSettings() {
  useLocale()
  const { isLoaded, checkUpdatesOnOpen, save } = useMenuStore()
  const [failed, setFailed] = useState(false)

  const change = (checkUpdatesOnOpen: boolean) => {
    setFailed(false)
    save({ checkUpdatesOnOpen }).catch((cause: unknown) => {
      console.error('[Settings]', cause)
      setFailed(true)
    })
  }

  return (
    <section aria-labelledby="settings-updates">
      <h3 id="settings-updates">{t('settings.updates')}</h3>
      <Check
        id="settings-check-updates"
        label={t('settings.checkUpdates')}
        description={t('settings.checkUpdatesHint')}
        checked={checkUpdatesOnOpen}
        disabled={!isLoaded}
        onChange={change}
      />
      {failed && <p className="message is-error" role="alert">{t('settings.changeNotSaved')}</p>}
    </section>
  )
}
