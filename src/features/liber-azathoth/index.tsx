import { useState } from 'react'
import { AssetPlayer } from '../../audio/AssetPlayer'
import { useAudioStore } from '../../state/audio.store'
import { AUDIO_MIME_TYPES } from '../../shared/local-audio'
import type { Asset, AssetType } from '../../shared/types/investigation.types'
import type { AssetUpdate } from '../../shared/types/ipc'
import { isTrimmed } from '../../shared/trim'
import AssetEditorModal from './AssetEditorModal'
import { formatTime } from './editor'
import './library.css'

const TYPE_LABELS: Record<AssetType, string> = {
  music: 'Música',
  ambience: 'Ambiente',
  sfx: 'Efeito',
  voice: 'Voz'
}
const TYPE_OPTIONS = Object.entries(TYPE_LABELS).map(([value, label]) => (
  <option key={value} value={value}>{label}</option>
))
const EXTENSIONS = Object.keys(AUDIO_MIME_TYPES)

function cutLabel({ start_ms, end_ms }: Asset): string {
  const time = (ms: number) => formatTime(ms, { compact: true })
  return `Corte: ${time(start_ms)} ${end_ms === null ? 'até o fim' : `a ${time(end_ms)}`}`
}

/**
 * Library — Liber Azathoth (Tela de Início)
 *
 * Imports local files and edits their metadata. The original files are only
 * referenced: they are never copied, changed or deleted.
 */
export default function Library() {
  const { assets, addAsset, updateAsset, removeAsset } = useAudioStore()
  const [importType, setImportType] = useState<AssetType>('music')
  const [error, setError] = useState<string | null>(null)
  const [editing, setEditing] = useState<Asset | null>(null)

  const importFiles = async (files: File[]) => {
    setError(null)
    const failed: string[] = []
    for (const file of files) {
      try {
        const asset = await window.api.importAsset({
          title: file.name.replace(/\.[^.]+$/, ''),
          type: importType,
          file_path: window.api.getPathForFile(file)
        })
        addAsset(asset)
      } catch (cause) {
        console.error('[Library]', cause)
        failed.push(file.name)
      }
    }
    if (failed.length > 0) {
      setError(`Não foi possível importar: ${failed.join(', ')}. Formatos aceitos: ${EXTENSIONS.join(', ')}.`)
    }
  }

  const save = async (asset: Asset, change: AssetUpdate) => {
    setError(null)
    updateAsset(asset.id, change)
    try {
      await window.api.updateAsset(asset.id, change)
    } catch (cause) {
      console.error('[Library]', cause)
      updateAsset(asset.id, asset)
      setError(`Não foi possível salvar "${asset.title}".`)
    }
  }

  const changeVolume = (asset: Asset, volume: number) => {
    AssetPlayer.setVolume(asset.id, volume)
    void save(asset, { volume })
  }

  const changeType = (asset: Asset, type: AssetType) => {
    // Loops and one-shots have different controls and buses.
    AssetPlayer.forget(asset.id)
    void save(asset, { type })
  }

  const remove = async (asset: Asset) => {
    setError(null)
    try {
      await window.api.deleteAsset(asset.id)
      AssetPlayer.forget(asset.id)
      removeAsset(asset.id)
    } catch (cause) {
      console.error('[Library]', cause)
      setError(`Não foi possível remover "${asset.title}".`)
    }
  }

  return (
    <>
      <div
        className="feature-library"
        onDragOver={(e) => e.preventDefault()}
        onDrop={(e) => {
          e.preventDefault()
          void importFiles([...e.dataTransfer.files])
        }}
      >
        <h2>Liber Azathoth</h2>

        <div className="library-import">
          <label>
            Importar como{' '}
            <select value={importType} onChange={(e) => setImportType(e.target.value as AssetType)}>
              {TYPE_OPTIONS}
            </select>
          </label>
          <label>
            Escolha os arquivos ou arraste-os para cá{' '}
            <input
              type="file"
              multiple
              accept={EXTENSIONS.join(',')}
              onChange={(e) => {
                const files = [...(e.target.files ?? [])]
                e.target.value = '' // lets the same file be chosen again
                void importFiles(files)
              }}
            />
          </label>
        </div>

        {error && <p className="library-error" role="alert">{error}</p>}

        <ul className="library-list">
          {assets.map((asset) => (
            <li key={asset.id}>
              <div className="library-title">
                <span>{asset.title}</span>
                {isTrimmed(asset) && <span className="library-meta">{cutLabel(asset)}</span>}
                {(asset.type === 'sfx' || asset.type === 'voice') && asset.tags.length > 0 && (
                  <span className="library-meta">Tags: {asset.tags.join(', ')}</span>
                )}
              </div>
              <select
                aria-label={`Tipo de ${asset.title}`}
                value={asset.type}
                onChange={(e) => changeType(asset, e.target.value as AssetType)}
              >
                {TYPE_OPTIONS}
              </select>
              <input
                type="range"
                aria-label={`Volume de ${asset.title}`}
                min={0}
                max={1}
                step={0.01}
                value={asset.volume}
                onChange={(e) => changeVolume(asset, Number(e.target.value))}
              />
              <button aria-label={`Editar ${asset.title}`} onClick={() => setEditing(asset)}>Editar</button>
              <button onClick={() => void remove(asset)}>Remover</button>
            </li>
          ))}
        </ul>
      </div>
      {/* Outside the drop zone, so files dropped on the editor are not imported. */}
      {editing && <AssetEditorModal asset={editing} onClose={() => setEditing(null)} />}
    </>
  )
}
