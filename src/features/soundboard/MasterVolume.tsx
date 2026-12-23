import { PiSpeakerHighFill } from 'react-icons/pi'
import { saveMasterVolume, useVolumeStore } from '../../state/volume.store'
import VolumeSlider from '../../shared/ui/volume-slider/volume-slider'

/** `onSaved` says if the volume, which changes anyway, will be there the next time. */
export default function MasterVolume({ onSaved }: { onSaved: (isSaved: boolean) => void }) {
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
        label="Volume geral"
        caption={<><PiSpeakerHighFill aria-hidden="true" /><span className="master-caption">Volume geral</span></>}
        value={master}
        onChange={change}
      />
    </div>
  )
}
