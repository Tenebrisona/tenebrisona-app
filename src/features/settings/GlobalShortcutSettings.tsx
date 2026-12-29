import { useEffect, useState } from 'react'
import { useGlobalShortcutsStore } from '../../state/global-shortcuts.store'
import { EFFECT_SHORTCUT_IDS, globalLabel } from '../../shared/global-shortcuts'
import type { GlobalShortcutId } from '../../shared/global-shortcuts'
import { t } from '../../shared/i18n'
import { useLocale } from '../../shared/i18n/use-locale'
import { GLOBAL_SHORTCUT_MODES } from '../../shared/types/settings.types'
import type { GlobalShortcutMode } from '../../shared/types/settings.types'

const modeTexts = () => ({
  off: { label: t('settings.globalOff'), description: t('settings.globalOffHint') },
  'alt-shift': { label: 'Alt+Shift', description: t('settings.globalAltShiftHint') },
  'ctrl-alt-shift': { label: 'Ctrl+Alt+Shift', description: t('settings.globalCtrlAltShiftHint') }
})

const COMMANDS = [
  ['level1', 'shortcuts.level1'], ['level2', 'shortcuts.level2'], ['level3', 'shortcuts.level3'], ['vacuum', 'shortcuts.vacuum'],
  ['dialogue', 'shortcuts.dialogue'], ['push', 'settings.globalPush'], ['pushSuccess', 'settings.globalPushSuccess'], ['pushFail', 'settings.globalPushFail']
] as const satisfies readonly (readonly [GlobalShortcutId, string])[]

export default function GlobalShortcutSettings() {
  useLocale()
  const texts = modeTexts()
  const { mode, load, setMode } = useGlobalShortcutsStore()
  const [failed, setFailed] = useState(false)
  const [refused, setRefused] = useState<{ mode: GlobalShortcutMode; ids: GlobalShortcutId[] } | null>(null)
  useEffect(() => void load(), [load])

  // Only a try, to tell what is taken: outside an investigation the keys go back to the system
  useEffect(() => {
    if (mode === 'off') return
    let isCurrent = true
    const check = async () => {
      const ids = await window.api.claimGlobalShortcuts(mode)
      await window.api.claimGlobalShortcuts('off')
      if (isCurrent) setRefused({ mode, ids })
    }
    check().catch((cause: unknown) => console.error('[Settings]', cause))
    return () => {
      isCurrent = false
    }
  }, [mode])

  const change = (next: GlobalShortcutMode) => {
    setFailed(false)
    setMode(next).catch((cause: unknown) => {
      console.error('[Settings]', cause)
      setFailed(true)
    })
  }

  return (
    <section aria-labelledby="settings-global-shortcuts">
      <h3 id="settings-global-shortcuts">{t('settings.global')}</h3>
      <p className="hint">{t('settings.globalHint')}</p>
      <fieldset className="settings-radios settings-shortcut-mode">
        <legend className="visually-hidden">{t('settings.global')}</legend>
        {GLOBAL_SHORTCUT_MODES.map((value) => (
          <label key={value}>
            <input
              type="radio"
              name="global-shortcuts"
              value={value}
              checked={mode === value}
              aria-labelledby={`global-${value}`}
              aria-describedby={`global-${value}-description`}
              onChange={() => change(value)}
            />
            <span>
              <span id={`global-${value}`}>{texts[value].label}</span>
              <small id={`global-${value}-description`}>{texts[value].description}</small>
            </span>
          </label>
        ))}
      </fieldset>
      {failed && <p className="message is-error" role="alert">{t('settings.choiceNotSaved')}</p>}
      {mode !== 'off' && (
        <>
          {refused?.mode === mode && refused.ids.length > 0 && (
            <p className="message is-error" role="alert">{t('settings.globalTaken', { keys: refused.ids.map((id) => globalLabel(id, mode)).join(', ') })}</p>
          )}
          <div className="settings-shortcuts is-global">
            <dl>
              {COMMANDS.map(([id, actionKey]) => (
                <div key={id}>
                  <dt><kbd>{globalLabel(id, mode)}</kbd></dt>
                  <dd>{t(actionKey)}</dd>
                </div>
              ))}
              <div>
                <dt><kbd>{t('shortcuts.range', { first: globalLabel(EFFECT_SHORTCUT_IDS[0], mode), last: '9' })}</kbd></dt>
                <dd>{t('shortcuts.effects')}</dd>
              </div>
            </dl>
          </div>
        </>
      )}
    </section>
  )
}
