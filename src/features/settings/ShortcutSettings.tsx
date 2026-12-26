import { useEffect, useState } from 'react'
import { useShortcutsStore } from '../../state/shortcuts.store'
import { t } from '../../shared/i18n'
import { useLocale } from '../../shared/i18n/use-locale'
import { COMPARE_KEY, keyLabel } from '../../shared/shortcuts'
import type { ShortcutMode } from '../../shared/types/settings.types'
import { shortcutGroups } from './shortcuts'

const MODES = ['on', 'alt', 'off'] as const satisfies readonly ShortcutMode[]
const modeTexts = () => ({
  on: { label: t('settings.shortcutsOn'), description: t('settings.shortcutsOnHint') },
  alt: { label: t('settings.shortcutsAlt'), description: t('settings.shortcutsAltHint') },
  off: { label: t('settings.shortcutsOff'), description: t('settings.shortcutsOffHint') }
})

export default function ShortcutSettings() {
  useLocale()
  const texts = modeTexts()
  const { mode, load, setMode } = useShortcutsStore()
  const [failed, setFailed] = useState(false)
  const homeKey = keyLabel('M', mode)
  const compareKey = keyLabel(COMPARE_KEY, mode)
  useEffect(() => void load(), [load])

  const change = (next: ShortcutMode) => {
    setFailed(false)
    setMode(next).catch((cause: unknown) => {
      console.error('[Settings]', cause)
      setFailed(true)
    })
  }

  return (
    <section aria-labelledby="settings-shortcuts">
      <h3 id="settings-shortcuts">{t('settings.shortcuts')}</h3>
      <fieldset className="settings-radios settings-shortcut-mode">
        <legend className="visually-hidden">{t('settings.shortcutsMode')}</legend>
        {MODES.map((value) => (
          <label key={value}>
            <input
              type="radio"
              name="shortcuts"
              value={value}
              checked={mode === value}
              aria-labelledby={`shortcuts-${value}`}
              aria-describedby={`shortcuts-${value}-description`}
              onChange={() => change(value)}
            />
            <span>
              <span id={`shortcuts-${value}`}>{texts[value].label}</span>
              <small id={`shortcuts-${value}-description`}>{texts[value].description}</small>
            </span>
          </label>
        ))}
      </fieldset>
      {failed && (
        <p className="message is-error" role="alert">{t('settings.choiceNotSaved')}</p>
      )}
      {shortcutGroups(mode).map(({ title, items }) => (
        <div key={title} className="settings-shortcuts">
          <h4>{title}</h4>
          <dl>
            {items.map(({ keys, action }) => (
              <div key={action}>
                <dt>{keys.map((key) => <kbd key={key}>{key}</kbd>)}</dt>
                <dd>{action}</dd>
              </div>
            ))}
          </dl>
        </div>
      ))}
      {compareKey && (
        <div className="settings-shortcuts">
          <h4>{t('settings.voiceShortcuts')}</h4>
          <dl>
            <div>
              <dt><kbd>{compareKey}</kbd></dt>
              <dd>{t('settings.voiceCompare')}</dd>
            </div>
          </dl>
        </div>
      )}
      {/* A home screen has no list in shortcuts.ts, which is about the session */}
      <div className="settings-shortcuts">
        <h4>{t('settings.homeShortcuts')}</h4>
        {homeKey && (
          <dl>
            <div>
              <dt><kbd>{homeKey}</kbd></dt>
              <dd>{t('settings.homeMusic')}</dd>
            </div>
          </dl>
        )}
        <p>{t('settings.homeArrows')}</p>
      </div>
      <p className="hint">{t('settings.shortcutsRest')}</p>
    </section>
  )
}
