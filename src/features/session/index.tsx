import { useCallback, useEffect, useState, useSyncExternalStore } from 'react'
import { slotOf } from '../../audio/native-sound-slots'
import { NativeSounds } from '../../audio/NativeSounds'
import { StingerPools } from '../../audio/StingerPools'
import { isNativeSoundId } from '../../shared/native-sounds'
import type { KeyboardEvent, ReactNode } from 'react'
import { useAudioStore } from '../../state/audio.store'
import { useDiscordStore } from '../../state/discord.store'
import { useInvestigatorsStore } from '../../state/investigators.store'
import { usePlaylistsStore } from '../../state/playlists.store'
import { useScenesStore } from '../../state/scenes.store'
import { useShortcutsStore } from '../../state/shortcuts.store'
import type { Investigation } from '../../shared/types/investigation.types'
import TruncationTip from '../../shared/ui/truncation-tip/truncation-tip'
import { SESSION_SHORTCUTS } from '../../shared/shortcuts'
import { useGlobalShortcuts } from '../../shared/ui/use-global-shortcuts'
import { useHotkeys } from '../../shared/ui/use-hotkeys'
import { touchInvestigation } from '../investigations/investigation.store'
import InvestigatorsPanel from '../investigations/InvestigatorsPanel'
import { useSessionLogStore } from '../investigations/session-log.store'
import MythosMeter from '../mythos-meter'
import { MYTHOS_HOTKEYS } from '../mythos-meter/levels'
import ChasePanel from '../chase'
import { CHASE_HOTKEYS } from '../chase/hotkeys'
import PushRoll from '../push-roll'
import SanityRail from '../sanity'
import Timeline from '../timeline'
import Soundboard from '../soundboard'
import PlaylistsPanel from '../soundboard/PlaylistsPanel'
import ScenesPanel from '../soundboard/ScenesPanel'
import { cancelScene } from '../soundboard/scene-player'
import { useCollectionsStore } from '../../state/collections.store'
import { useLoadoutStore } from '../../state/loadout.store'
import Notices from '../soundboard/Notices'
import type { Notice } from '../soundboard/Notices'
import VoicePanel from '../voice-modulator'
import { useDuckingSaveStore, useVoice } from '../voice-modulator/voice'
import DossierPanel from './DossierPanel'
import LiveDossier from './LiveDossier'
import Readiness from './Readiness'
import SessionHeader from './SessionHeader'
import Station from './Station'
import TensionStation from './TensionStation'
import type { TensionTab } from './TensionStation'
import { SESSION_GLOBAL_ACTIONS, useClaimedShortcuts } from './global-shortcuts'
import { SUBMIX_HOTKEYS } from './submix-hotkeys'
import { TABS } from './tabs'
import type { TabId } from './tabs'
import { useFailedLoop } from './useFailedLoop'
import { useSeekWarmup } from './useSeekWarmup'
import { useSession } from './useSession'
import { t } from '../../shared/i18n'
import { useLocale } from '../../shared/i18n/use-locale'
import './session.css'

const DOSSIER_KEY = SESSION_SHORTCUTS.dossier.keys[0].toLowerCase()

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
  const [isSubmixSaved, setIsSubmixSaved] = useState(true)
  const [tab, setTab] = useState<TabId>('investigators')
  const [stationTab, setStationTab] = useState<TensionTab>('tension')
  const [isDossierOpen, setIsDossierOpen] = useState(false)
  const [jot, setJot] = useState('')
  // Preparo has its own
  if (mode !== 'live' && isDossierOpen) setIsDossierOpen(false)
  const toggleDossier = useCallback(() => setIsDossierOpen((isOpen) => !isOpen), [])
  const closeDossier = useCallback(() => setIsDossierOpen(false), [])
  const { mic } = useVoice()
  const isDuckingUnsaved = useDuckingSaveStore((s) => s.hasFailed)
  const nativeProblems = useSyncExternalStore(NativeSounds.subscribeProblems, NativeSounds.getProblems)

  // Before useSession, whose cleanup calms the tension and saves the timeline
  useEffect(() => cancelScene, [investigation.id])
  useEffect(() => () => useDuckingSaveStore.setState({ hasFailed: false }), [])
  useSession(investigation.id)
  useSeekWarmup()
  const shortcuts = useShortcutsStore((s) => s.mode)
  useEffect(() => void useShortcutsStore.getState().load(), [])
  useHotkeys(MYTHOS_HOTKEYS, shortcuts)
  useHotkeys(CHASE_HOTKEYS, shortcuts)
  useHotkeys(SUBMIX_HOTKEYS, shortcuts)
  useHotkeys(mode === 'live' ? { [DOSSIER_KEY]: toggleDossier } : {}, shortcuts)
  useGlobalShortcuts(SESSION_GLOBAL_ACTIONS)
  const takenKeys = useClaimedShortcuts()
  // Also after a visit to the Liber Azathoth, where a sound may have been removed
  useEffect(() => {
    void usePlaylistsStore.getState().load(investigation.id)
    void useScenesStore.getState().load(investigation.id)
    void useLoadoutStore.getState().load(investigation.id)
    useCollectionsStore.getState().load().catch((cause: unknown) => console.error('[Session]', cause))
  }, [investigation.id])
  useEffect(() => touchInvestigation(investigation.id), [investigation.id])

  const failedLoop = useFailedLoop()
  const discordNotice = useDiscordNotice()

  const notices = [
    failedLoop,
    discordNotice,
    investigatorError?.(),
    logError?.(),
    isVolumeSaved && isSubmixSaved ? null : t('session.volumeNotSaved'),
    takenKeys.length > 0 ? t('settings.globalTaken', { keys: takenKeys.join(', ') }) : null,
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
        isDossierOpen={isDossierOpen}
        onToggleDossier={toggleDossier}
        onVolumeSaved={setIsVolumeSaved}
        onSubmixSaved={setIsSubmixSaved}
      />
      {mode === 'live' ? (
        <LiveView notices={notices} hasVoice={investigation.live_voice_enabled === 1} stationTab={stationTab} onStationTab={setStationTab}>
          {isDossierOpen && <LiveDossier investigation={investigation} notices={notices} jot={jot} onJot={setJot} onClose={closeDossier} />}
        </LiveView>
      ) : (
        <>
          <Notices notices={notices} />
          <PrepView tab={tab} onTab={setTab} investigation={investigation} onOpenLibrary={onOpenLibrary} />
        </>
      )}
    </div>
  )
}

/** Only for a transmission that stopped by itself: the table hears nothing, and nothing on this side tells it. */
function useDiscordNotice(): string | null {
  const { state, error, isInterrupted } = useDiscordStore((s) => s.status)
  const hasEncoderFailed = useDiscordStore((s) => s.hasEncoderFailed)
  if (hasEncoderFailed) return t('discord.encoderFailed')
  if (state === 'reconnecting') return t('discord.lostNotice')
  return isInterrupted && error ? t('discord.endedNotice', { reason: t(`discord.error_${error}`) }) : null
}

/** The table hears the sound of the app where the Keeper expects a file. */
function describeProblems(names: string[]): string | null {
  if (names.length === 0) return null
  return names.length === 1
    ? t('session.nativeFileFailed', { name: names[0] })
    : t('session.nativeFilesFailed', { count: names.length })
}

type LiveViewProps = {
  notices: Notice[]
  hasVoice: boolean
  stationTab: TensionTab
  onStationTab: (tab: TensionTab) => void
  /** What lies over the stage, if anything. */
  children: ReactNode
}

function LiveView({ notices, hasVoice, stationTab, onStationTab, children }: LiveViewProps) {
  return (
    <div className="session-live">
      <TruncationTip selector=".sanity-name, .strip-name, .strip-detail">
        <Station id="table" title={t('live.table')}><SanityRail /></Station>
        <Station id="stage" title={t('live.stage')} isCovered={Boolean(children)}><Soundboard mode="live" notices={notices} /></Station>
      </TruncationTip>
      <TensionStation tab={stationTab} onTab={onStationTab} hasVoice={hasVoice} />
      {children}
    </div>
  )
}

type PrepViewProps = {
  tab: TabId
  onTab: (tab: TabId) => void
  investigation: Investigation
  onOpenLibrary: () => void
}

function PrepView({ tab, onTab, investigation, onOpenLibrary }: PrepViewProps) {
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
        {tab === 'investigators' && <InvestigatorsPanel investigationId={investigation.id} />}
        {tab === 'timeline' && <Timeline investigationId={investigation.id} />}
        {tab === 'sounds' && (
          <Soundboard mode="prep" onOpenLibrary={onOpenLibrary} />
        )}
        {tab === 'playlists' && <PlaylistsPanel />}
        {tab === 'scenes' && <ScenesPanel />}
        {tab === 'tension' && (
          <div className="session-columns is-tension">
            <div>
              <MythosMeter mode="prep" />
              <PushRoll />
            </div>
            <ChasePanel mode="prep" />
          </div>
        )}
        {tab === 'voice' && <VoicePanel mode="prep" />}
        {tab === 'dossier' && <DossierPanel investigation={investigation} onTab={onTab} />}
      </div>
      {/* The dossier has it in full */}
      {tab !== 'dossier' && <Readiness investigation={investigation} variant="line" onTab={onTab} />}
    </div>
  )
}
