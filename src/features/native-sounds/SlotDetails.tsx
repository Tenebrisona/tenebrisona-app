import { useEffect, useRef, useState } from 'react'
import { PiFolderOpenFill } from 'react-icons/pi'
import type { NativeSoundParam } from '../../shared/native-sounds'
import type { Asset } from '../../shared/types/investigation.types'
import Credit from './Credit'
import type { SlotRowProps } from './SlotRow'
import { ACCEPT, importFile, ImportError } from './import-file'
import { DESCRIPTIONS, isDefault, paramText } from './labels'

type SlotDetailsProps = SlotRowProps & {
  /** The one in use. */
  file: Asset | undefined
}

export default function SlotDetails({ slot, config, files, file, isLocked, onChange, onReset }: SlotDetailsProps) {
  const { id, name, params } = slot
  /** The Keeper asked for a file, and still has to say which. */
  const [isChoosing, setIsChoosing] = useState(false)
  const [importing, setImporting] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const panel = useRef<HTMLDivElement>(null)
  // Under the last visible row, it would open out of sight
  useEffect(() => {
    void panel.current?.scrollIntoView({ block: 'nearest' })
  }, [])
  const isCustom = config.mode === 'custom' || isChoosing
  const shown = config.mode === 'custom' ? params.filter(({ worksWithFile }) => worksWithFile) : params
  // The last file stays saved, so that the two can be compared
  const lastId = files.some((asset) => asset.id === config.custom_asset_id) ? config.custom_asset_id : null

  const choose = async (assetId: number) => {
    // A slot that is off by default was only waiting for a sound
    await onChange(id, { mode: 'custom', custom_asset_id: assetId, ...(!slot.enabled && { enabled: true }) })
    setIsChoosing(false)
  }

  const bring = async (chosen: File) => {
    setImporting(true)
    setError(null)
    try {
      await choose(await importFile(id, chosen))
    } catch (cause) {
      if (!(cause instanceof ImportError)) console.error('[NativeSounds]', cause)
      setError(cause instanceof ImportError ? cause.message : 'Não foi possível importar o arquivo. Tente de novo.')
    } finally {
      setImporting(false)
    }
  }

  return (
    <div ref={panel} className="native-details" id={`native-details-${id}`} role="group" aria-label={`Ajustes de ${name}`}>
      <p className="hint">{DESCRIPTIONS[id]}</p>

      <div className="native-source">
        <div className="segments" role="group" aria-label={`Origem de ${name}`}>
          <button
            type="button"
            aria-pressed={!isCustom}
            disabled={isLocked}
            onClick={() => {
              setIsChoosing(false)
              setError(null)
              if (config.mode === 'custom') void onChange(id, { mode: 'synthetic' })
            }}
          >
            Som do app
          </button>
          <button
            type="button"
            aria-pressed={isCustom}
            disabled={isLocked}
            onClick={() => {
              if (config.mode === 'custom') return
              if (lastId !== null) void onChange(id, { mode: 'custom' })
              else setIsChoosing(true)
            }}
          >
            Meu arquivo
          </button>
        </div>
        {isCustom && (
          <>
            <select
              aria-label={`Arquivo de ${name}`}
              value={config.mode === 'custom' ? String(config.custom_asset_id) : ''}
              disabled={isLocked || importing}
              onChange={(e) => void choose(Number(e.target.value))}
            >
              {config.mode !== 'custom' && <option value="" disabled>{files.length > 0 ? 'Escolher da biblioteca' : 'A biblioteca está vazia'}</option>}
              {files.map((asset) => (
                <option key={asset.id} value={asset.id}>{asset.title}{asset.missing_flag === 1 ? ' (não encontrado)' : ''}</option>
              ))}
            </select>
            <label className={`library-file ${importing ? 'is-busy' : ''}`}>
              <PiFolderOpenFill aria-hidden="true" />
              {importing ? 'Importando…' : 'Importar arquivo'}
              <input
                className="visually-hidden"
                type="file"
                accept={ACCEPT}
                aria-label={`Importar arquivo para ${name}`}
                aria-disabled={importing || isLocked}
                onClick={(e) => (importing || isLocked) && e.preventDefault()}
                onChange={(e) => {
                  const chosen = e.target.files?.[0]
                  e.target.value = '' // lets the same file be chosen again
                  if (chosen) void bring(chosen)
                }}
              />
            </label>
          </>
        )}
      </div>
      {error && <p className="message is-error" role="alert">{error}</p>}
      {file?.credit && <Credit credit={file.credit} />}

      {shown.length > 0 && (
        <div className="native-params">
          {shown.map((param) => (
            <ParamSlider
              key={param.id}
              param={param}
              value={config.dsp_params[param.id]}
              isLocked={isLocked}
              onChange={(value) => void onChange(id, { dsp_params: { [param.id]: value } })}
            />
          ))}
        </div>
      )}
      {config.mode === 'custom' && shown.length < params.length && (
        <p className="hint">Os outros ajustes deste som só valem para o som do app.</p>
      )}

      <div className="actions">
        {/* Not disabled: the focus would be lost on the button that was just pressed */}
        <button
          type="button"
          aria-disabled={isLocked || isDefault(config)}
          onClick={() => !isLocked && !isDefault(config) && void onReset(id).then(() => setIsChoosing(false))}
        >
          Restaurar padrão
        </button>
      </div>
    </div>
  )
}

type ParamSliderProps = {
  param: NativeSoundParam
  value: number
  isLocked: boolean
  onChange: (value: number) => void
}

function ParamSlider({ param, value, isLocked, onChange }: ParamSliderProps) {
  const text = paramText(param, value)
  return (
    <label className="native-param">
      <span>{param.label}</span>
      <output className="numeric" aria-hidden="true">{text}</output>
      <input
        type="range"
        min={param.min}
        max={param.max}
        step={param.step}
        value={value}
        disabled={isLocked}
        aria-label={param.label}
        aria-valuetext={text}
        onChange={(e) => onChange(Number(e.target.value))}
      />
    </label>
  )
}
