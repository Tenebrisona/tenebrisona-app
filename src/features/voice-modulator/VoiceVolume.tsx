import { useState } from 'react'
import { MAX_VOICE_VOLUME } from '../../shared/types/settings.types'
import { saveVoiceVolume, useVolumeStore } from '../../state/volume.store'
import VolumeSlider from '../../shared/ui/volume-slider/volume-slider'
import { t } from '../../shared/i18n'
import { useLocale } from '../../shared/i18n/use-locale'

export default function VoiceVolume() {
  useLocale()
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
      <VolumeSlider label={t('voice.volume')} caption={t('voice.volume')} value={voice} max={MAX_VOICE_VOLUME} onChange={change} />
      {failed && (
        <p className="message is-error" role="alert">{t('voice.volumeNotSaved')}</p>
      )}
    </>
  )
}
