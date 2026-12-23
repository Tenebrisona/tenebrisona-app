import { useState } from 'react'
import { AssetPlayer } from '../../audio/AssetPlayer'
import { useAudioStore } from '../../state/audio.store'
import { assertEffectLength, EffectTooLongError } from '../../audio/effect-limit'
import { assetUrl, AUDIO_MIME_TYPES } from '../../shared/local-audio'
import type { Asset, AssetType } from '../../shared/types/investigation.types'
import type { AssetUpdate } from '../../shared/types/ipc'
import { isTrimmed } from '../../shared/trim'
import AnalysisStatus from './AnalysisStatus'
import AssetEditorModal from './AssetEditorModal'
import RemoveAssetModal from './RemoveAssetModal'
import { useAnalysisStore } from './analysis.store'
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
const EFFECT_LIMIT = 'Efeitos e vozes podem ter até 10 minutos, porque ficam na memória para tocar na hora'
const EXTENSIONS = Object.keys(AUDIO_MIME_TYPES)

const isEffect = (type: AssetType) => type === 'sfx' || type === 'voice'

async function assertFileFits(file: File): Promise<void> {
  const url = URL.createObjectURL(file)
  try {
    await assertEffectLength(url)
  } finally {
    URL.revokeObjectURL(url)
  }
}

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
  const { assets, assetsStatus, loadAssets, addAsset, updateAsset, removeAsset } = useAudioStore()
  const [importType, setImportType] = useState<AssetType>('music')
  const [error, setError] = useState<string | null>(null)
  const [notice, setNotice] = useState<string | null>(null)
  const [editing, setEditing] = useState<Asset | null>(null)
  const [removing, setRemoving] = useState<Asset | null>(null)

  const importFiles = async (files: File[]) => {
    setError(null)
    setNotice(null)
    const repeated: string[] = []
    const failed: string[] = []
    const tooLong: string[] = []
    for (const file of files) {
      try {
        if (isEffect(importType)) await assertFileFits(file)
        const { asset, isNew } = await window.api.importAsset({
          title: file.name.replace(/\.[^.]+$/, ''),
          type: importType,
          file_path: window.api.getPathForFile(file)
        })
        if (isNew) {
          addAsset(asset)
          if (!isEffect(asset.type)) useAnalysisStore.getState().enqueue(asset.id)
        } else repeated.push(asset.title)
      } catch (cause) {
        console.error('[Library]', cause)
        const list = cause instanceof EffectTooLongError ? tooLong : failed
        list.push(file.name)
      }
    }
    if (repeated.length > 0) setNotice(`Já na biblioteca: ${repeated.join(', ')}. Nada mudou.`)
    const problems: string[] = []
    if (tooLong.length > 0) {
      problems.push(`Longo demais: ${tooLong.join(', ')}. ${EFFECT_LIMIT}. Importe como Música ou Ambiente.`)
    }
    if (failed.length > 0) {
      problems.push(`Não foi possível importar: ${failed.join(', ')}. Formatos aceitos: ${EXTENSIONS.join(', ')}.`)
    }
    if (problems.length > 0) setError(problems.join(' '))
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

  const changeType = async (asset: Asset, type: AssetType) => {
    if (isEffect(type) && !isEffect(asset.type)) {
      setError(null)
      try {
        await assertEffectLength(assetUrl(asset.id))
      } catch (cause) {
        console.error('[Library]', cause)
        setError(
          cause instanceof EffectTooLongError
            ? `"${asset.title}" é longo demais. ${EFFECT_LIMIT}.`
            : `Não foi possível ler "${asset.title}". O arquivo pode ter sido movido ou estar em um formato não suportado.`
        )
        return
      }
    }
    // Loops and one-shots have different controls and buses.
    AssetPlayer.forget(asset.id)
    void save(asset, { type })
  }

  const remove = async (asset: Asset) => {
    setError(null)
    await window.api.deleteAsset(asset.id)
    AssetPlayer.forget(asset.id)
    useAnalysisStore.getState().cancel(asset.id)
    removeAsset(asset.id)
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
          <p className="library-hint">{EFFECT_LIMIT}. Músicas e ambientes não têm limite.</p>
        </div>

        {notice && <p className="library-notice" role="status">{notice}</p>}
        {error && <p className="library-error" role="alert">{error}</p>}

        {assetsStatus === 'error' && (
          <div className="library-error" role="alert">
            <p>Não foi possível ler a biblioteca. Seus sons não aparecem, mas isso não quer dizer que foram apagados.</p>
            <button type="button" onClick={() => void loadAssets()}>Tentar de novo</button>
          </div>
        )}
        {assetsStatus === 'ready' && assets.length === 0 && (
          <p className="library-hint">Nenhum som ainda. Importe o primeiro acima.</p>
        )}

        <ul className="library-list">
          {assets.map((asset) => (
            <li key={asset.id}>
              <div className="library-title">
                <span>{asset.title}</span>
                {isTrimmed(asset) && <span className="library-meta">{cutLabel(asset)}</span>}
                {!isEffect(asset.type) && <AnalysisStatus asset={asset} />}
                {isEffect(asset.type) && asset.tags.length > 0 && (
                  <span className="library-meta">Tags: {asset.tags.join(', ')}</span>
                )}
              </div>
              <select
                aria-label={`Tipo de ${asset.title}`}
                value={asset.type}
                onChange={(e) => void changeType(asset, e.target.value as AssetType)}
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
              <button aria-label={`Remover ${asset.title}`} onClick={() => setRemoving(asset)}>Remover</button>
            </li>
          ))}
        </ul>
      </div>
      {/* Outside the drop zone, so files dropped on the editor are not imported. */}
      {editing && <AssetEditorModal asset={editing} onClose={() => setEditing(null)} />}
      {removing && (
        <RemoveAssetModal asset={removing} onConfirm={() => remove(removing)} onClose={() => setRemoving(null)} />
      )}
    </>
  )
}
