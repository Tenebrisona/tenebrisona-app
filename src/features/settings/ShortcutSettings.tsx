import { useEffect, useState } from 'react'
import { useShortcutsStore } from '../../state/shortcuts.store'
import type { ShortcutMode } from '../../shared/types/settings.types'
import { shortcutGroups } from './shortcuts'

const MODE_OPTIONS: { value: ShortcutMode; label: string; description: string }[] = [
  { value: 'on', label: 'Uma tecla', description: 'Letras e números disparam sozinhos.' },
  { value: 'alt', label: 'Com Alt', description: 'Letras e números só com Alt. Bom para quem dita ou esbarra no teclado.' },
  { value: 'off', label: 'Desligados', description: 'Letras e números não fazem nada. F1 a F8 e Esc continuam.' }
]

export default function ShortcutSettings() {
  const { mode, load, setMode } = useShortcutsStore()
  const [failed, setFailed] = useState(false)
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
      <h3 id="settings-shortcuts">Atalhos do teclado</h3>
      <fieldset className="settings-radios settings-shortcut-mode">
        <legend className="visually-hidden">Atalhos de letra e número</legend>
        {MODE_OPTIONS.map(({ value, label, description }) => (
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
              <span id={`shortcuts-${value}`}>{label}</span>
              <small id={`shortcuts-${value}-description`}>{description}</small>
            </span>
          </label>
        ))}
      </fieldset>
      {failed && (
        <p className="message is-error" role="alert">Não foi possível salvar a escolha, e a anterior continua valendo. Tente de novo.</p>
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
      <p className="hint">As teclas descansam enquanto você digita ou com uma janela aberta.</p>
    </section>
  )
}
