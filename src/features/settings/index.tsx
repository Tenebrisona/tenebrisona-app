import { t } from '../../shared/i18n'
import { useLocale } from '../../shared/i18n/use-locale'
import type { DatabaseFailure } from '../../shared/types/ipc'
import CreditsSettings from './CreditsSettings'
import Diagnostics from './Diagnostics'
import LanguageSettings from './LanguageSettings'
import LibrarySettings from './LibrarySettings'
import MotionSettings from './MotionSettings'
import ShortcutSettings from './ShortcutSettings'
import SoundSettings from './SoundSettings'
import VoiceDuckingSettings from './VoiceDuckingSettings'
import './settings.css'

type SettingsProps = {
  /** Null while the database is working. */
  databaseFailure: DatabaseFailure | null
  /** If the file of the music came with the app. Null until it is known. */
  hasMenuMusic: boolean | null
  /** Where the focus starts, when it is not at the top. */
  focus: 'credits' | null
}

export default function Settings({ databaseFailure, hasMenuMusic, focus }: SettingsProps) {
  useLocale()
  return (
    <div className="feature-settings">
      <h2>{t('settings.title')}</h2>
      <div className="settings-columns">
        <div className="settings-choices">
          <SoundSettings hasMenuMusic={hasMenuMusic} />
          <VoiceDuckingSettings />
          <LibrarySettings />
          <LanguageSettings />
          <MotionSettings />
          <Diagnostics databaseFailure={databaseFailure} />
        </div>
        <div className="settings-choices">
          <ShortcutSettings />
          <CreditsSettings isFocused={focus === 'credits'} />
        </div>
      </div>
    </div>
  )
}
