import { t } from '../../shared/i18n'
import { useLocale } from '../../shared/i18n/use-locale'
import type { DatabaseFailure } from '../../shared/types/ipc'
import CoverKeySettings from './CoverKeySettings'
import CreditsSettings from './CreditsSettings'
import DeviceSettings from './DeviceSettings'
import DiscordSettings from './DiscordSettings'
import Diagnostics from './Diagnostics'
import GlobalShortcutSettings from './GlobalShortcutSettings'
import LanguageSettings from './LanguageSettings'
import LibrarySettings from './LibrarySettings'
import MotionSettings from './MotionSettings'
import ShortcutSettings from './ShortcutSettings'
import SoundSettings from './SoundSettings'
import UpdateSettings from './UpdateSettings'
import VoiceDuckingSettings from './VoiceDuckingSettings'
import VttSettings from './VttSettings'
import './settings.css'

type SettingsProps = {
  /** Null while the database is working. */
  databaseFailure: DatabaseFailure | null
  /** If the file of the music came with the app. Null until it is known. */
  hasMenuMusic: boolean | null
}

export default function Settings({ databaseFailure, hasMenuMusic }: SettingsProps) {
  useLocale()
  return (
    <div className="feature-settings">
      <h2 className="has-rule">{t('settings.title')}</h2>
      <div className="settings-columns">
        <div className="settings-choices">
          <SoundSettings hasMenuMusic={hasMenuMusic} />
          <DeviceSettings />
          <DiscordSettings />
          <VoiceDuckingSettings />
        </div>
        <div className="settings-choices">
          <LibrarySettings />
          <CoverKeySettings />
          <LanguageSettings />
          <MotionSettings />
          <UpdateSettings />
          <Diagnostics databaseFailure={databaseFailure} />
        </div>
        <div className="settings-choices">
          <ShortcutSettings />
          <GlobalShortcutSettings />
          <VttSettings />
          <CreditsSettings />
        </div>
      </div>
    </div>
  )
}
