import { useEffect, useState, useSyncExternalStore } from 'react'
import { slotOf } from '../../audio/native-sound-slots'
import { NativeSounds } from '../../audio/NativeSounds'
import { StingerPools } from '../../audio/StingerPools'
import { isNativeSoundId } from '../../shared/native-sounds'
import type { KeyboardEvent } from 'react'
import { useAudioStore } from '../../state/audio.store'
import { useInvestigatorsStore } from '../../state/investigators.store'
import { usePlaylistsStore } from '../../state/playlists.store'
import { useScenesStore } from '../../state/scenes.store'
import { useShortcutsStore } from '../../state/shortcuts.store'
import type { Investigation } from '../../shared/types/investigation.types'
import TruncationTip from '../../shared/ui/truncation-tip/truncation-tip'
import { useHotkeys } from '../../shared/ui/use-hotkeys'
import InvestigatorsPanel from '../investigations/InvestigatorsPanel'
import { useSessionLogStore } from '../investigations/session-log.store'
import MythosMeter from '../mythos-meter'
import { MYTHOS_HOTKEYS } from '../mythos-meter/levels'
import PushRoll from '../push-roll'
import SanityRail from '../sanity'
import Timeline from '../timeline'
import Soundboard from '../soundboard'
import PlaylistsPanel from '../soundboard/PlaylistsPanel'
import ScenesPanel from '../soundboard/ScenesPanel'
import { cancelScene } from '../soundboard/scene-player'
import Notices from '../soundboard/Notices'
import type { Notice } from '../soundboard/Notices'
import VoicePanel from '../voice-modulator'
import { useDuckingSaveStore, useVoice } from '../voice-modulator/voice'
import SessionHeader from './SessionHeader'
import { useFailedLoop } from './useFailedLoop'
import { useSession } from './useSession'
import { t } from '../../shared/i18n'
import { useLocale } from '../../shared/i18n/use-locale'
import './session.css'

type SessionProps = {
  investigation: Investigation
  /** Back to the list of investigations. */
  onClose: () => void
  /** To the main menu; the investigation stays open. */
  onExit: () => void
  onOpenLibrary: () => void
}

/**
 * Session — a mesa de jogo, dentro de uma investigação. Preparo has every
 * control, one subject at a time; Ao Vivo has only what is used in a scene, all
 * in one screen.
 */
export default function Session({ investigation, onClose, onExit, onOpenLibrary }: SessionProps) {
  useLocale()
  const mode = useAudioStore((s) => s.sessionMode)
  const investigatorError = useInvestigatorsStore((s) => s.saveError)
  const logError = useSessionLogStore((s) => s.saveError)
  const [isVolumeSaved, setIsVolumeSaved] = useState(true)
  const [tab, setTab] = useState<TabId>('investigators')
  const { mic } = useVoice()
  const isDuckingUnsaved = useDuckingSaveStore((s) => s.hasFailed)
  const nativeProblems = useSyncExternalStore(NativeSounds.subscribeProblems, NativeSounds.getProblems)

  // Before useSession, whose cleanup calms the tension and saves the timeline
  useEffect(() => cancelScene, [investigation.id])
  useEffect(() => () => useDuckingSaveStore.setState({ hasFailed: false }), [])
  useSession(investigation.id)
  const shortcuts = useShortcutsStore((s) => s.mode)
  useEffect(() => void useShortcutsStore.getState().load(), [])
  useHotkeys(MYTHOS_HOTKEYS, shortcuts)
  // Also after a visit to the Liber Azathoth, where a sound may have been removed
  useEffect(() => {
    void usePlaylistsStore.getState().load(investigation.id)
    void useScenesStore.getState().load(investigation.id)
  }, [investigation.id])

  const failedLoop = useFailedLoop()

  const notices = [
    failedLoop,
    investigatorError?.(),
    logError?.(),
    isVolumeSaved ? null : t('session.volumeNotSaved'),
    // The tab of the voice says it next to the button
    mic === 'failed' && (mode === 'live' || tab !== 'voice') ? t('voice.micFailed') : null,
    isDuckingUnsaved && (mode === 'live' || tab !== 'voice') ? t('voice.duckingNotSaved') : null,
    describeProblems([...nativeProblems.keys()].map((id) => (isNativeSoundId(id) ? slotOf(id).name : StingerPools.titleOf(id))))
  ].flatMap((text) => (text ? [{ text }] : []))

  return (
    <div className={`feature-session is-${mode}`}>
      <SessionHeader
        title={investigation.title}
        onClose={onClose}
        onExit={onExit}
        onOpenTension={() => setTab('tension')}
        onVolumeSaved={setIsVolumeSaved}
      />
      {mode === 'live' ? (
        <LiveView notices={notices} />
      ) : (
        <>
          <Notices notices={notices} />
          <PrepView tab={tab} onTab={setTab} investigationId={investigation.id} onOpenLibrary={onOpenLibrary} />
        </>
      )}
    </div>
  )
}

/** The table hears the sound of the app where the Keeper expects a file. */
function describeProblems(names: string[]): string | null {
  if (names.length === 0) return null
  return names.length === 1
    ? t('session.nativeFileFailed', { name: names[0] })
    : t('session.nativeFilesFailed', { count: names.length })
}

function LiveView({ notices }: { notices: Notice[] }) {
  return (
    <div className="session-live">
      <TruncationTip selector=".sanity-name, .strip-name, .strip-detail">
        <SanityRail />
        <Soundboard mode="live" notices={notices} />
      </TruncationTip>
      <div className="session-tension">
        <MythosMeter mode="live" />
        <PushRoll />
        <VoicePanel mode="live" />
      </div>
    </div>
  )
}

const TABS = ['investigators', 'sounds', 'playlists', 'scenes', 'tension', 'voice', 'timeline'] as const
type TabId = (typeof TABS)[number]

type PrepViewProps = {
  tab: TabId
  onTab: (tab: TabId) => void
  investigationId: number
  onOpenLibrary: () => void
}

function PrepView({ tab, onTab, investigationId, onOpenLibrary }: PrepViewProps) {
  useLocale()
  const moveTab = (e: KeyboardEvent) => {
    const step = { ArrowRight: 1, ArrowLeft: -1 }[e.key]
    if (!step) return
    const next = TABS[(TABS.indexOf(tab) + step + TABS.length) % TABS.length]
    onTab(next)
    document.getElementById(`session-tab-${next}`)?.focus()
  }

  return (
    <div className="session-prep">
      <div className="session-tabs" role="tablist" aria-label={t('session.tabs')} onKeyDown={moveTab}>
        {TABS.map((id) => (
          <button
            key={id}
            id={`session-tab-${id}`}
            type="button"
            role="tab"
            className="index-tab"
            data-ui-sound="small"
            aria-selected={tab === id}
            aria-controls="session-tabpanel"
            tabIndex={tab === id ? 0 : -1}
            onClick={() => onTab(id)}
          >
            {t(`session.tab_${id}`)}
          </button>
        ))}
      </div>
      <div id="session-tabpanel" className="session-tabpanel" role="tabpanel" aria-labelledby={`session-tab-${tab}`} tabIndex={-1}>
        {tab === 'investigators' && <InvestigatorsPanel investigationId={investigationId} />}
        {tab === 'timeline' && <Timeline investigationId={investigationId} />}
        {tab === 'sounds' && (
          <>
            <div className="session-library">
              <p className="hint">{t('session.libraryHint')}</p>
              <button type="button" onClick={onOpenLibrary}>{t('session.openLibrary')}</button>
            </div>
            <Soundboard mode="prep" />
          </>
        )}
        {tab === 'playlists' && <PlaylistsPanel />}
        {tab === 'scenes' && <ScenesPanel />}
        {tab === 'tension' && (
          <div className="session-columns">
            <MythosMeter mode="prep" />
            <PushRoll />
          </div>
        )}
        {tab === 'voice' && <VoicePanel mode="prep" />}
      </div>
    </div>
  )
}
