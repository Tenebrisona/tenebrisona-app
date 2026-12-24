import { useState } from 'react'
import { t } from '../../shared/i18n'
import type { MessageKey } from '../../shared/i18n'
import { useLocale } from '../../shared/i18n/use-locale'
import VolumeSlider from '../../shared/ui/volume-slider/volume-slider'
import { useMenuStore } from '../../state/menu.store'
import { saveMasterVolume, useVolumeStore } from '../../state/volume.store'
import Check from './Check'

type SoundSettingsProps = {
  /** If the file of the music came with the app. Null until it is known. */
  hasMenuMusic: boolean | null
}

export default function SoundSettings({ hasMenuMusic }: SoundSettingsProps) {
  useLocale()
  const master = useVolumeStore((s) => s.master)
  const { menuMusicEnabled, menuMusicVolume, uiSoundsEnabled, save } = useMenuStore()
  const [failure, setFailure] = useState<Extract<MessageKey, `settings.${string}NotSaved`> | null>(null)

  const attempt = (saving: Promise<void>, message: NonNullable<typeof failure>) => {
    saving.then(
      () => setFailure(null),
      (cause: unknown) => {
        console.error('[Settings]', cause)
        setFailure(message)
      }
    )
  }

  return (
    <section aria-labelledby="settings-sound">
      <h3 id="settings-sound">{t('settings.sound')}</h3>
      <VolumeSlider
        label={t('settings.masterVolume')}
        caption={t('settings.masterVolume')}
        value={master}
        onChange={(volume) => attempt(saveMasterVolume(volume), 'settings.masterVolumeNotSaved')}
      />
      <p className="hint">{t('settings.masterVolumeHint')}</p>
      <div className="settings-group">
        <Check
          id="settings-menu-music"
          label={t('settings.menuMusic')}
          description={hasMenuMusic === false ? t('settings.menuMusicUnavailable') : t('settings.menuMusicHint')}
          checked={menuMusicEnabled && hasMenuMusic !== false}
          disabled={!hasMenuMusic}
          onChange={(checked) => attempt(save({ menuMusicEnabled: checked }), 'settings.changeNotSaved')}
        />
        <VolumeSlider
          label={t('settings.menuMusicVolume')}
          caption={t('settings.menuMusicVolume')}
          value={menuMusicVolume}
          disabled={!hasMenuMusic || !menuMusicEnabled}
          onChange={(volume) => attempt(save({ menuMusicVolume: volume }), 'settings.changeNotSaved')}
        />
        <Check
          id="settings-ui-sounds"
          label={t('settings.uiSounds')}
          description={t('settings.uiSoundsHint')}
          checked={uiSoundsEnabled}
          onChange={(checked) => attempt(save({ uiSoundsEnabled: checked }), 'settings.changeNotSaved')}
        />
      </div>
      {failure && <p className="message is-error" role="alert">{t(failure)}</p>}
    </section>
  )
}
