import { memo } from 'react'
import type { ReactNode } from 'react'
import { PiCaretDownBold, PiPlayFill, PiStopFill } from 'react-icons/pi'
import type { FileProblem } from '../../audio/NativeSounds'
import type { NativeSoundSlot } from '../../audio/native-sound-slots'
import type { NativeSoundConfig, NativeSoundId, NativeSoundUpdate } from '../../shared/native-sounds'
import type { Asset } from '../../shared/types/investigation.types'
import { t } from '../../shared/i18n'
import { useLocale } from '../../shared/i18n/use-locale'
import VolumeSlider from '../../shared/ui/volume-slider/volume-slider'
import type { FileActions } from './file-actions'
import FileProblemNote from './FileProblemNote'
import SlotDetails from './SlotDetails'
import { problemText } from './labels'

export type SlotRowProps = {
  slot: NativeSoundSlot
  config: NativeSoundConfig
  /** What the slot can use, by title. */
  files: Asset[]
  fileActions: FileActions
  problem: FileProblem | null
  isPlaying: boolean
  isOpen: boolean
  /** Before the configuration is read, a change could be made over the wrong values. */
  isLocked: boolean
  onListen: (id: NativeSoundId) => void
  onToggle: (id: NativeSoundId | null) => void
  onChange: (id: NativeSoundId, change: NativeSoundUpdate) => Promise<void>
  /** Left out when the row belongs to something that resets everything at once. */
  onReset?: (id: NativeSoundId) => Promise<void>
  /** In place of the source of the sound, when something else plays instead of it. */
  summary?: ReactNode
  /** Something else here is not in its default. */
  isChanged?: boolean
  /** More settings, before the ones of the slot. */
  children?: ReactNode
}

/** One line with what is used the most. The rest opens under it. */
export default memo(function SlotRow(props: SlotRowProps) {
  const { slot: { id, name, maxVolume }, config, files, fileActions, problem, isPlaying, isOpen, isLocked, summary, onListen, onToggle, onChange } = props
  useLocale()
  const file = config.mode === 'custom' ? files.find((asset) => asset.id === config.custom_asset_id) : undefined

  return (
    <li className={config.enabled ? '' : 'is-off'} data-slot={id}>
      <div className="native-row">
        <button
          type="button"
          className={`is-icon ${isPlaying ? 'is-sounding' : ''}`}
          aria-label={isPlaying ? t('nativeSounds.stopOf', { name }) : t('nativeSounds.listenOf', { name })}
          onClick={() => onListen(id)}
        >
          {isPlaying ? <PiStopFill aria-hidden="true" /> : <PiPlayFill aria-hidden="true" />}
        </button>
        <p className="native-name">
          <span>{name}</span>
          <span className="hint">
            {!config.enabled && t('nativeSounds.offPrefix')}
            {summary ?? (problem ? t('nativeSounds.appInstead') : file ? t('nativeSounds.usingFile', { title: file.title }) : t('nativeSounds.appSound'))}
          </span>
        </p>
        <VolumeSlider
          label={t('nativeSounds.volumeOf', { name })}
          value={Math.min(config.volume, maxVolume)}
          max={maxVolume}
          disabled={isLocked}
          onChange={(volume) => void onChange(id, { volume })}
        />
        <label className="native-switch">
          <input
            type="checkbox"
            checked={config.enabled}
            disabled={isLocked}
            aria-label={t('nativeSounds.enabledOf', { name })}
            onChange={(e) => void onChange(id, { enabled: e.target.checked })}
          />
          {t('nativeSounds.enabled')}
        </label>
        <button
          type="button"
          className={`is-quiet is-icon native-more ${isOpen ? 'is-open' : ''}`}
          aria-label={t('nativeSounds.settingsOf', { name })}
          aria-expanded={isOpen}
          aria-controls={`native-details-${id}`}
          onClick={() => onToggle(isOpen ? null : id)}
        >
          <PiCaretDownBold aria-hidden="true" />
        </button>
      </div>
      {problem && (
        <FileProblemNote problem={problem} text={problemText(id, problem)} asset={file} fileActions={fileActions} />
      )}
      {isOpen && <SlotDetails {...props} file={file} />}
    </li>
  )
})
