import { useEffect, useState } from 'react'
import { useLibrarySettingsStore } from '../../state/library-settings.store'

export default function LibrarySettings() {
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
      <h3 id="settings-library">Biblioteca</h3>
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
          <span id="settings-copy">Copiar arquivos importados para a pasta do app</span>
          <small id="settings-copy-description">
            Mover ou apagar o arquivo de onde ele veio não deixa o som mudo. A cópia ocupa espaço no disco, e o original não
            muda. Vale para o que você importar daqui em diante.
          </small>
        </span>
      </label>
      {failed && (
        <p className="message is-error" role="alert">Não foi possível salvar a escolha, e a anterior continua valendo. Tente de novo.</p>
      )}
    </section>
  )
}
