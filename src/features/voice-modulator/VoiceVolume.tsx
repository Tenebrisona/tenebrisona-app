import { useState } from 'react'
import { MAX_VOICE_VOLUME } from '../../shared/types/settings.types'
import { saveVoiceVolume, useVolumeStore } from '../../state/volume.store'
import VolumeSlider from '../../shared/ui/volume-slider/volume-slider'

export default function VoiceVolume() {
  const voice = useVolumeStore((s) => s.voice)
  const [failed, setFailed] = useState(false)

  const change = (volume: number) => {
    saveVoiceVolume(volume).then(
      () => setFailed(false),
      (cause: unknown) => {
        console.error('[VoiceVolume]', cause)
        setFailed(true)
      }
    )
  }

  return (
    <>
      <VolumeSlider label="Volume da voz" caption="Volume da voz" value={voice} max={MAX_VOICE_VOLUME} onChange={change} />
      {failed && (
        <p className="message is-error" role="alert">O volume mudou, mas não foi salvo. Ao reabrir o app, volta o anterior.</p>
      )}
    </>
  )
}
