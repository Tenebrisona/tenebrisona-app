import { useEffect, useState } from 'react'
import type { KeyboardEvent } from 'react'
import { useAudioStore } from '../../state/audio.store'
import { useInvestigatorsStore } from '../../state/investigators.store'
import { usePlaylistsStore } from '../../state/playlists.store'
import { useScenesStore } from '../../state/scenes.store'
import { THRESHOLD_LABELS } from '../../shared/game-labels'
import type { Investigation } from '../../shared/types/investigation.types'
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
import MasterVolume from '../soundboard/MasterVolume'
import VoicePanel from '../voice-modulator'
import { changeSessionMode } from './session-mode'
import { useSession } from './useSession'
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
  const mode = useAudioStore((s) => s.sessionMode)
  const groupSanity = useInvestigatorsStore((s) => s.groupSanity)
  const groupThreshold = useInvestigatorsStore((s) => s.groupThreshold)
  const groupMode = useInvestigatorsStore((s) => s.groupMode)
  const investigatorError = useInvestigatorsStore((s) => s.saveError)
  const logError = useSessionLogStore((s) => s.saveError)

  // Before useSession, whose cleanup calms the tension and saves the timeline
  useEffect(() => cancelScene, [investigation.id])
  useSession(investigation.id)
  useHotkeys(MYTHOS_HOTKEYS)
  // Also after a visit to the Liber Azathoth, where a sound may have been removed
  useEffect(() => {
    void usePlaylistsStore.getState().load(investigation.id)
    void useScenesStore.getState().load(investigation.id)
  }, [investigation.id])

  return (
    <div className={`feature-session is-${mode}`}>
      <header className="session-header">
        <button type="button" className="session-back" onClick={onClose}>← Investigações</button>
        <h2 title={investigation.title}>{investigation.title}</h2>
        <div className="session-modes" role="group" aria-label="Modo da sessão">
          <button type="button" aria-pressed={mode === 'prep'} onClick={() => changeSessionMode('prep')}>Preparo</button>
          <button type="button" aria-pressed={mode === 'live'} onClick={() => changeSessionMode('live')}>Ao Vivo</button>
        </div>
        {groupSanity !== null && (
          <p className={`session-group is-${groupThreshold}`} role="status">
            {groupMode === 'worst' ? 'Pior' : 'Média'} <strong>{groupSanity}</strong>, {THRESHOLD_LABELS[groupThreshold]}
          </p>
        )}
        <MasterVolume />
        <button type="button" onClick={onExit}>Menu principal</button>
      </header>
      {[investigatorError, logError].map((message) => message && (
        <p key={message} className="session-error" role="alert">{message}</p>
      ))}
      {mode === 'live' ? <LiveView /> : <PrepView investigationId={investigation.id} onOpenLibrary={onOpenLibrary} />}
    </div>
  )
}

function LiveView() {
  return (
    <div className="session-live">
      <SanityRail />
      <Soundboard mode="live" />
      <div className="session-tension">
        <MythosMeter mode="live" />
        <PushRoll />
        <VoicePanel mode="live" />
      </div>
    </div>
  )
}

const TABS = [
  { id: 'investigators', label: 'Investigadores' },
  { id: 'sounds', label: 'Sons' },
  { id: 'playlists', label: 'Playlists' },
  { id: 'scenes', label: 'Cenas' },
  { id: 'tension', label: 'Tensão' },
  { id: 'voice', label: 'Voz' },
  { id: 'timeline', label: 'Linha do tempo' }
] as const
type TabId = (typeof TABS)[number]['id']

function PrepView({ investigationId, onOpenLibrary }: { investigationId: number; onOpenLibrary: () => void }) {
  const [tab, setTab] = useState<TabId>('investigators')

  const moveTab = (e: KeyboardEvent) => {
    const step = { ArrowRight: 1, ArrowLeft: -1 }[e.key]
    if (!step) return
    const next = TABS[(TABS.findIndex(({ id }) => id === tab) + step + TABS.length) % TABS.length].id
    setTab(next)
    document.getElementById(`session-tab-${next}`)?.focus()
  }

  return (
    <div className="session-prep">
      <div className="session-tabs" role="tablist" aria-label="Preparo" onKeyDown={moveTab}>
        {TABS.map(({ id, label }) => (
          <button
            key={id}
            id={`session-tab-${id}`}
            type="button"
            role="tab"
            aria-selected={tab === id}
            aria-controls="session-tabpanel"
            tabIndex={tab === id ? 0 : -1}
            onClick={() => setTab(id)}
          >
            {label}
          </button>
        ))}
      </div>
      <div id="session-tabpanel" className="session-tabpanel" role="tabpanel" aria-labelledby={`session-tab-${tab}`} tabIndex={-1}>
        {tab === 'investigators' && <InvestigatorsPanel investigationId={investigationId} />}
        {tab === 'timeline' && <Timeline investigationId={investigationId} />}
        {tab === 'sounds' && (
          <>
            <p className="session-hint session-library">
              Tipos, cortes e tags ficam no Liber Azathoth.{' '}
              <button type="button" onClick={onOpenLibrary}>Abrir o Liber Azathoth</button>
            </p>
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
        {tab === 'voice' && (
          <div className="session-columns">
            <VoicePanel mode="prep" />
            <p className="session-hint">
              A voz sai transformada pelas caixas de som. Use fones ou afaste o microfone delas para não apitar. O
              microfone continua aberto ao mudar para o Ao Vivo e fecha quando você sai da investigação.
            </p>
          </div>
        )}
      </div>
    </div>
  )
}
