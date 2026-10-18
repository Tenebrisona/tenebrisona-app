import { useEffect, useId, useRef, useState } from 'react'
import type { FormEvent } from 'react'
import { PiCheckBold } from 'react-icons/pi'
import { t } from '../../shared/i18n'
import { useLocale } from '../../shared/i18n/use-locale'
import { COVER_KEY_MAX_LENGTH, COVER_KEY_PROVIDERS } from '../../shared/types/ipc'
import type { CoverKeyProvider, CoverKeys } from '../../shared/types/ipc'

const NAMES: Record<CoverKeyProvider, string> = { pexels: 'Pexels', pixabay: 'Pixabay' }

export default function CoverKeySettings() {
  useLocale()
  const [keys, setKeys] = useState<CoverKeys | null>(null)
  const [failed, setFailed] = useState(false)
  useEffect(() => {
    window.api.getCoverKeys().then(setKeys, (cause: unknown) => console.error('[Settings]', cause))
  }, [])

  const change = async (provider: CoverKeyProvider, key: string | null) => {
    setFailed(false)
    try {
      setKeys(await window.api.setCoverKey(provider, key))
      return true
    } catch (cause) {
      console.error('[Settings]', cause)
      setFailed(true)
      return false
    }
  }

  return (
    <section aria-labelledby="settings-cover-keys">
      <h3 id="settings-cover-keys">{t('settings.coverKeys')}</h3>
      <details>
        <summary>{t('settings.coverKeysSummary')}</summary>
        <p className="hint">{t('settings.coverKeysHint')}</p>
        {COVER_KEY_PROVIDERS.map((provider) => (
          <KeyField key={provider} name={NAMES[provider]} isSaved={keys?.[provider] ?? false} onChange={(key) => change(provider, key)} />
        ))}
        {failed && <p className="message is-error" role="alert">{t('settings.coverKeyNotSaved')}</p>}
      </details>
    </section>
  )
}

type KeyFieldProps = {
  name: string
  isSaved: boolean
  /** Null removes the key. False means that nothing was saved. */
  onChange: (key: string | null) => Promise<boolean>
}

function KeyField({ name, isSaved, onChange }: KeyFieldProps) {
  useLocale()
  const id = useId()
  const [key, setKey] = useState('')
  const field = useRef<HTMLInputElement>(null)

  const save = async (event: FormEvent) => {
    event.preventDefault()
    if (key.trim() && await onChange(key.trim())) setKey('')
  }

  return (
    <form className="settings-key" onSubmit={(event) => void save(event)}>
      <div className="field">
        <label htmlFor={id}>{t('settings.coverKeyOf', { name })}</label>
        <input
          ref={field}
          id={id}
          type="password"
          autoComplete="off"
          spellCheck={false}
          maxLength={COVER_KEY_MAX_LENGTH}
          aria-describedby={`${id}-state`}
          value={key}
          onChange={(e) => setKey(e.target.value)}
        />
      </div>
      <button type="submit" aria-disabled={!key.trim()} aria-label={t('settings.coverKeySaveOf', { name })}>{t('settings.coverKeySave')}</button>
      {isSaved && (
        <button type="button" className="is-quiet is-danger" aria-label={t('settings.coverKeyRemoveOf', { name })} onClick={() => void onChange(null).then((isDone) => isDone && field.current?.focus())}>
          {t('settings.coverKeyRemove')}
        </button>
      )}
      <p id={`${id}-state`} className="hint" role="status">
        {isSaved && <PiCheckBold aria-hidden="true" />} {t(isSaved ? 'settings.coverKeySaved' : 'settings.coverKeyNone')}
      </p>
    </form>
  )
}
