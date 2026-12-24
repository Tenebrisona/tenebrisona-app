import { useEffect, useState } from 'react'
import { t } from '../../shared/i18n'
import { useLocale } from '../../shared/i18n/use-locale'
import { useLibrarySettingsStore } from '../../state/library-settings.store'

export default function LibrarySettings() {
  useLocale()
  const { copyImports, load, setCopyImports } = useLibrarySettingsStore()
  const [failed, setFailed] = useState(false)
  useEffect(() => void load(), [load])

  const change = (copy: boolean) => {
    setFailed(false)
    setCopyImports(copy).catch((cause: unknown) => {
      console.error('[Settings]', cause)
      setFailed(true)
    })
  }

  return (
    <section aria-labelledby="settings-library">
      <h3 id="settings-library">{t('settings.library')}</h3>
      <label className="settings-check">
        <input
          type="checkbox"
          checked={copyImports ?? false}
          disabled={copyImports === null}
          aria-labelledby="settings-copy"
          aria-describedby="settings-copy-description"
          onChange={(e) => change(e.target.checked)}
        />
        <span>
          <span id="settings-copy">{t('settings.copyImports')}</span>
          <small id="settings-copy-description">{t('settings.copyImportsHint')}</small>
        </span>
      </label>
      {failed && (
        <p className="message is-error" role="alert">{t('settings.choiceNotSaved')}</p>
      )}
    </section>
  )
}
