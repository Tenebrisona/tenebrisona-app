import { useEffect, useRef, useState } from 'react'
import { PiFolderOpenFill } from 'react-icons/pi'
import type { NativeSoundParam } from '../../shared/native-sounds'
import type { Asset } from '../../shared/types/investigation.types'
import { t } from '../../shared/i18n'
import { useLocale } from '../../shared/i18n/use-locale'
import Credit from './Credit'
import type { SlotRowProps } from './SlotRow'
import { ACCEPT, importFile, ImportError } from './import-file'
import { isDefault, paramText } from './labels'

type SlotDetailsProps = SlotRowProps & {
  /** The one in use. */
  file: Asset | undefined
}

export default function SlotDetails({ slot, config, files, file, isLocked, onChange, onReset }: SlotDetailsProps) {
  useLocale()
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
      setError(cause instanceof ImportError ? cause.message : t('nativeSounds.importFailed'))
    } finally {
      setImporting(false)
    }
  }

  return (
    <div ref={panel} className="native-details" id={`native-details-${id}`} role="group" aria-label={t('nativeSounds.settingsOf', { name })}>
      <p className="hint">{t(`nativeSounds.description.${id}`)}</p>

      <div className="native-source">
        <div className="segments" role="group" aria-label={t('nativeSounds.sourceOf', { name })}>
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
            {t('nativeSounds.appSound')}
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
            {t('nativeSounds.myFile')}
          </button>
        </div>
        {isCustom && (
          <>
            <select
              aria-label={t('nativeSounds.fileOf', { name })}
              value={config.mode === 'custom' ? String(config.custom_asset_id) : ''}
              disabled={isLocked || importing}
              onChange={(e) => void choose(Number(e.target.value))}
            >
              {config.mode !== 'custom' && <option value="" disabled>{files.length > 0 ? t('nativeSounds.chooseFromLibrary') : t('nativeSounds.libraryEmpty')}</option>}
              {files.map((asset) => (
                <option key={asset.id} value={asset.id}>{asset.missing_flag === 1 ? t('nativeSounds.notFoundSuffix', { title: asset.title }) : asset.title}</option>
              ))}
            </select>
            <label className={`library-file ${importing ? 'is-busy' : ''}`}>
              <PiFolderOpenFill aria-hidden="true" />
              {importing ? t('nativeSounds.importing') : t('nativeSounds.importFile')}
              <input
                className="visually-hidden"
                type="file"
                accept={ACCEPT}
                aria-label={t('nativeSounds.importFileFor', { name })}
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
        <p className="hint">{t('nativeSounds.onlyAppSound')}</p>
      )}

      <div className="actions">
        {/* Not disabled: the focus would be lost on the button that was just pressed */}
        <button
          type="button"
          aria-disabled={isLocked || isDefault(config)}
          onClick={() => !isLocked && !isDefault(config) && void onReset(id).then(() => setIsChoosing(false))}
        >
          {t('nativeSounds.reset')}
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
  useLocale()
  const text = paramText(param, value)
  const label = t(`nativeSounds.param.${param.labelKey}`)
  return (
    <label className="native-param">
      <span>{label}</span>
      <output className="numeric" aria-hidden="true">{text}</output>
      <input
        type="range"
        min={param.min}
        max={param.max}
        step={param.step}
        value={value}
        disabled={isLocked}
        aria-label={label}
        aria-valuetext={text}
        onChange={(e) => onChange(Number(e.target.value))}
      />
    </label>
  )
}
