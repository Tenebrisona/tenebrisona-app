import { useState } from 'react'
import { saveMasterVolume, useVolumeStore } from '../../state/volume.store'
import VolumeSlider from '../../shared/ui/volume-slider/volume-slider'

export default function MasterVolume() {
  const master = useVolumeStore((s) => s.master)
  const [failed, setFailed] = useState(false)

  const change = (volume: number) => {
    saveMasterVolume(volume).then(
      () => setFailed(false),
      (cause: unknown) => {
        console.error('[Soundboard]', cause)
        setFailed(true)
      }
    )
  }

  return (
    <div className="master-volume">
      <VolumeSlider label="Volume geral" caption="Volume geral" value={master} onChange={change} />
      {failed && <p role="alert">Mudou, mas não foi salvo para a próxima vez.</p>}
    </div>
  )
}
