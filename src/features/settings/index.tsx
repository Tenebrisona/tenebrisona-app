import { useState } from 'react'
import { useAudioDevicesStore } from '../../audio/audio-devices.store'
import { t } from '../../shared/i18n'
import { useLocale } from '../../shared/i18n/use-locale'
import type { DatabaseFailure } from '../../shared/types/ipc'
import IndexTabs from '../../shared/ui/index-tabs/index-tabs'
import { useDiscordStore } from '../../state/discord.store'
import { useVttStore } from '../../state/vtt.store'
import BackupSettings from './BackupSettings'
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
import WhisperSettings from './WhisperSettings'
import { haveBackupsFailed, useBackupStatus } from './useBackupStatus'
import './settings.css'

const TABS = ['audio', 'table', 'library', 'system'] as const
type TabId = (typeof TABS)[number]

type SettingsProps = {
  /** Null while the database is working. */
  databaseFailure: DatabaseFailure | null
  /** If the file of the music came with the app. Null until it is known. */
  hasMenuMusic: boolean | null
}

/** The tabs with something broken inside, which would be out of sight in the others. */
function useProblems(hasSystemFailed: boolean): Record<TabId, boolean> {
  const isDeviceLost = useAudioDevicesStore((s) => s.isTableLost || s.isMonitorLost || s.isMicLost)
  const hasDiscordFailed = useDiscordStore((s) => s.status.state === 'error' || s.hasEncoderFailed || s.status.isMuted)
  const hasVttFailed = useVttStore((s) => s.status.state === 'failed' || s.status.hasOutdatedModule)
  return { audio: isDeviceLost, table: hasDiscordFailed || hasVttFailed, library: false, system: hasSystemFailed }
}

export default function Settings({ databaseFailure, hasMenuMusic }: SettingsProps) {
  useLocale()
  const [tab, setTab] = useState<TabId>('audio')
  const [backups, setBackups] = useBackupStatus()
  const problems = useProblems(databaseFailure !== null || haveBackupsFailed(backups))
  return (
    <div className="feature-settings">
      <header className="has-rule">
        <h2>{t('settings.title')}</h2>
        <IndexTabs
          name="settings"
          className="settings-tabs"
          label={t('settings.title')}
          tabs={TABS.map((id) => ({ id, label: t(`settings.tab_${id}`), warning: problems[id] ? t('library.tabWarning') : null }))}
          open={tab}
          onOpen={setTab}
        />
      </header>
      <div id="settings-tabpanel" className="settings-columns" role="tabpanel" aria-labelledby={`settings-tab-${tab}`} tabIndex={-1}>
        {tab === 'audio' && (
          <>
            <div className="settings-choices">
              <SoundSettings hasMenuMusic={hasMenuMusic} />
              <VoiceDuckingSettings />
            </div>
            <div className="settings-choices">
              <DeviceSettings />
            </div>
          </>
        )}
        {tab === 'table' && (
          <>
            <div className="settings-choices">
              <DiscordSettings />
            </div>
            <div className="settings-choices">
              <VttSettings />
              <WhisperSettings />
            </div>
          </>
        )}
        {tab === 'library' && (
          <>
            <div className="settings-choices">
              <LibrarySettings />
              <CoverKeySettings />
              <GlobalShortcutSettings />
            </div>
            <div className="settings-choices">
              <ShortcutSettings />
            </div>
          </>
        )}
        {tab === 'system' && (
          <>
            <div className="settings-choices">
              <LanguageSettings />
              <MotionSettings />
              <UpdateSettings />
              <Diagnostics databaseFailure={databaseFailure} />
            </div>
            <div className="settings-choices">
              <BackupSettings status={backups} onStatus={setBackups} />
              <CreditsSettings />
            </div>
          </>
        )}
      </div>
    </div>
  )
}
