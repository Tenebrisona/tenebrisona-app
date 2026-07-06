import { PiSpeakerHighFill } from 'react-icons/pi'
import { saveMasterVolume, useVolumeStore } from '../../state/volume.store'
import VolumeSlider from '../../shared/ui/volume-slider/volume-slider'
import { t } from '../../shared/i18n'
import { useLocale } from '../../shared/i18n/use-locale'

/** `onSaved` says if the volume, which changes anyway, will be there the next time. */
export default function MasterVolume({ onSaved }: { onSaved: (isSaved: boolean) => void }) {
  useLocale()
  const master = useVolumeStore((s) => s.master)

  const change = (volume: number) => {
    saveMasterVolume(volume).then(
      () => onSaved(true),
      (cause: unknown) => {
        console.error('[Soundboard]', cause)
        onSaved(false)
      }
    )
  }

  return (
    <div className="master-volume">
      <VolumeSlider
        label={t('sounds.masterVolume')}
        caption={<><PiSpeakerHighFill aria-hidden="true" /><span className="master-caption">{t('sounds.masterVolume')}</span></>}
        value={master}
        onChange={change}
      />
    </div>
  )
}
