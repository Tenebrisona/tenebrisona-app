import { useEffect, useRef, useState } from 'react'
import { PiFolderOpenFill, PiPencilSimpleFill, PiPlayFill, PiTrashFill } from 'react-icons/pi'
import { NativeSoundPreview } from '../../audio/NativeSoundPreview'
import { chaseRecording } from '../../shared/native-recordings'
import { CHASE_STYLES } from '../../shared/types/chase.types'
import type { Asset } from '../../shared/types/investigation.types'
import { t } from '../../shared/i18n'
import { useNativeSoundsStore } from '../../state/native-sounds.store'
import { useLocale } from '../../shared/i18n/use-locale'
// The same window finds a sound in the whole app
import SoundField from '../soundboard/SoundField'
import Credit from './Credit'
import ParamSlider from './ParamSlider'
import type { SlotRowProps } from './SlotRow'
import { isLastUse } from './file-actions'
import { ACCEPT, importFile, ImportError } from './import-file'
import { isDefault, paramText } from './labels'
import { revealRow } from './reveal'

type SlotDetailsProps = SlotRowProps & {
  /** The one in use. */
  file: Asset | undefined
}

export default function SlotDetails({ slot, config, files, file, fileActions, isLocked, isChanged = false, children, onChange, onReset }: SlotDetailsProps) {
  useLocale()
  const { id, name, params } = slot
  /** The Keeper asked for a file, and still has to say which. */
  const [isChoosing, setIsChoosing] = useState(false)
  const [importing, setImporting] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const panel = useRef<HTMLDivElement>(null)
  const appSoundButton = useRef<HTMLButtonElement>(null)
  // Under the last visible row, it would open out of sight
  useEffect(() => revealRow(panel.current), [])
  const isCustom = config.mode === 'custom' || isChoosing
  const hasTerrains = CHASE_STYLES.some((style) => chaseRecording(id, style) !== null)
  const isRecorded = useNativeSoundsStore((s) => s.recordings.includes(id))
  const shown = params.filter(({ worksWithFile, worksWithRecording }) =>
    worksWithFile || (config.mode === 'synthetic' && (!isRecorded || worksWithRecording)))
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
      await choose(await importFile(slot.isLoop ? 'ambience' : 'sfx', chosen))
    } catch (cause) {
      if (!(cause instanceof ImportError)) console.error('[NativeSounds]', cause)
      setError(cause instanceof ImportError ? cause.message : t('nativeSounds.importFailed'))
    } finally {
      setImporting(false)
    }
  }

  const letGo = (asset: Asset) => {
    const focus = () => appSoundButton.current?.focus()
    if (isLastUse(asset)) fileActions.onRemove(asset, focus)
    else void onChange(id, { mode: 'synthetic', custom_asset_id: null }).then(focus)
  }

  const canReset = !isLocked && (isChanged || !isDefault(config))

  return (
    <div ref={panel} className="native-details" id={`native-details-${id}`} role="group" aria-label={t('nativeSounds.settingsOf', { name })}>
      <p className="hint">{t(`nativeSounds.description.${id}`)}</p>
      {children}
      {hasTerrains && !isCustom && (
        <div className="native-terrains" role="group" aria-label={t('nativeSounds.terrainsOf', { name })}>
          <span className="hint">{t('nativeSounds.terrains')}</span>
          {CHASE_STYLES.map((style) => (
            <button key={style} type="button" onClick={() => void NativeSoundPreview.play(id, style)}>
              <PiPlayFill aria-hidden="true" />{t(`chase.style_${style}`)}
            </button>
          ))}
        </div>
      )}

      <div className="native-source">
        <div className="segments" role="group" aria-label={t('nativeSounds.sourceOf', { name })}>
          <button
            ref={appSoundButton}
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
            <SoundField
              label={t('nativeSounds.fileOf', { name })}
              sounds={files}
              value={config.mode === 'custom' ? file ?? null : null}
              placeholder={t(files.length > 0 ? 'nativeSounds.chooseFile' : 'nativeSounds.noFiles')}
              isDisabled={isLocked || importing || files.length === 0}
              onOpen={fileActions.stopPreviews}
              onChange={(asset) => void choose(asset.id)}
            />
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
      {file && (
        <div className="native-file-actions">
          <button type="button" className="is-quiet" aria-label={t('library.editOf', { title: file.title })} onClick={() => fileActions.onEdit(file)}>
            <PiPencilSimpleFill aria-hidden="true" />{t('library.edit')}
          </button>
          <button type="button" className="is-quiet is-danger" aria-label={t('library.removeOf', { title: file.title })} aria-disabled={isLocked} onClick={() => !isLocked && letGo(file)}>
            <PiTrashFill aria-hidden="true" />{t('library.remove')}
          </button>
        </div>
      )}
      {error && <p className="message is-error" role="alert">{error}</p>}
      {file?.credit && <Credit credit={file.credit} />}

      {shown.length > 0 && (
        <div className="native-params">
          {shown.map((param) => (
            <ParamSlider
              key={param.id}
              label={t(`nativeSounds.param.${param.labelKey}`)}
              min={param.min}
              max={param.max}
              step={param.step}
              value={config.dsp_params[param.id]}
              text={paramText(param, config.dsp_params[param.id])}
              isLocked={isLocked}
              onChange={(value) => void onChange(id, { dsp_params: { [param.id]: value } })}
            />
          ))}
        </div>
      )}
      {shown.length < params.length && (
        <p className="hint">{t(isRecorded ? 'nativeSounds.onlySynthetic' : 'nativeSounds.onlyAppSound')}</p>
      )}

      {onReset && (
        <div className="actions">
          {/* Not disabled: the focus would be lost on the button that was just pressed */}
          <button type="button" aria-disabled={!canReset} onClick={() => canReset && void onReset(id).then(() => setIsChoosing(false))}>
            {t('nativeSounds.reset')}
          </button>
        </div>
      )}
    </div>
  )
}
