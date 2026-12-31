import { PiCaretLeftBold, PiDiceFiveFill, PiDiscordLogoFill, PiEarFill, PiGaugeFill, PiMicrophoneFill, PiNotebookFill, PiPauseFill, PiPersonSimpleRunFill, PiPlayFill, PiSpeakerSlashFill } from 'react-icons/pi'
import { useAudioStore } from '../../state/audio.store'
import { useChaseStore } from '../../state/chase.store'
import type { ChaseState } from '../../state/chase-rules'
import { useDiscordStore } from '../../state/discord.store'
import { hasGroupScar } from '../../state/group-sanity'
import { useInvestigatorsStore } from '../../state/investigators.store'
import { isTense } from '../../state/mythos-rules'
import { useMythosStore } from '../../state/mythos.store'
import { useShortcutsStore } from '../../state/shortcuts.store'
import { useVolumeStore } from '../../state/volume.store'
import { MYTHOS_NUMERALS, thresholdLabel } from '../../shared/game-labels'
import { keyLabel, SESSION_SHORTCUTS } from '../../shared/shortcuts'
import { toggleVacuum } from '../mythos-meter/levels'
import MasterVolume from '../soundboard/MasterVolume'
import { toggleMicrophone, useVoice } from '../voice-modulator/voice'
import { LIVE_DOSSIER_ID } from './LiveDossier'
import SubmixControls from './SubmixControls'
import { changeSessionMode, togglePause, usePauseStore } from './session-mode'
import { t } from '../../shared/i18n'
import { useLocale } from '../../shared/i18n/use-locale'

type SessionHeaderProps = {
  title: string
  /** Back to the list of investigations. */
  onClose: () => void
  /** To the main menu; the investigation stays open. */
  onExit: () => void
  onOpenTension: () => void
  /** In Ao Vivo. */
  isDossierOpen: boolean
  onToggleDossier: () => void
  onVolumeSaved: (isSaved: boolean) => void
  onSubmixSaved: (isSaved: boolean) => void
}

const giveUpRoll = () => useMythosStore.getState().dispatch({ type: 'push_ended', result: null })

/** A signal leaves with its state, and the focus goes to the open tab. */
function turnOff(action: () => void) {
  action()
  setTimeout(() => {
    if (document.activeElement === document.body) document.querySelector<HTMLElement>('.session-tabs [aria-selected="true"]')?.focus()
  })
}

/** For who does not see the panel: the keys and the virtual tabletop change the chase from anywhere. */
function chaseStatus({ isActive, distance, lastEvent }: ChaseState): string {
  const happened = lastEvent && t(`session.chase_${lastEvent}`)
  const place = isActive && t('session.chaseStatus', { distance, place: t(`chase.distance_${distance}`) })
  return [happened, place].filter(Boolean).join(' ')
}

/**
 * SessionHeader — the mode and everything that changes the sound of the table.
 * Ao Vivo has one row, whose parts never move; Preparo has the ways out and
 * what Ao Vivo shows in its columns.
 */
export default function SessionHeader({ title, onClose, onExit, onOpenTension, isDossierOpen, onToggleDossier, onVolumeSaved, onSubmixSaved }: SessionHeaderProps) {
  useLocale()
  const mode = useAudioStore((s) => s.sessionMode)
  const level = useMythosStore((s) => s.level)
  const isVacuum = useMythosStore((s) => s.isVacuum)
  const isPushing = useMythosStore((s) => s.isPushing)
  const isMicOpen = useVoice().mic === 'on'
  const isDialogue = useVolumeStore((s) => s.dialogueMode)
  const isLive = mode === 'live'
  const chase = useChaseStore()
  const { isActive: isChasing, distance } = chase
  const isPaused = usePauseStore((s) => s.isPaused)
  const dossierKey = keyLabel(SESSION_SHORTCUTS.dossier.keys[0], useShortcutsStore((s) => s.mode))

  return (
    <header className={`session-header ${isVacuum ? 'is-vacuum' : ''}`}>
      <div className="session-modes segments" role="group" aria-label={t('session.modeGroup')}>
        <button type="button" data-ui-sound="small" aria-pressed={!isLive} onClick={() => changeSessionMode('prep')}>{t('session.prep')}</button>
        <button type="button" data-ui-sound="small" aria-pressed={isLive} onClick={() => changeSessionMode('live')}>{t('session.live')}</button>
      </div>
      <div className="session-title">
        {isLive ? (
          // The name opens the dossier, so that Ao Vivo gets no other control
          <h2>
            <button
              type="button"
              className="session-dossier is-quiet"
              aria-expanded={isDossierOpen}
              aria-controls={isDossierOpen ? LIVE_DOSSIER_ID : undefined}
              aria-label={t(isVacuum ? 'dossier.openVacuumLabel' : 'dossier.openLabel', { title })}
              aria-keyshortcuts={dossierKey}
              title={t(isVacuum ? 'dossier.openVacuumLabel' : 'dossier.openLabel', { title })}
              onClick={onToggleDossier}
            >
              <PiNotebookFill aria-hidden="true" />
              {isVacuum
                ? <span className="session-vacuum"><PiSpeakerSlashFill aria-hidden="true" />{t('session.vacuumOn')}</span>
                : <span className="session-dossier-name">{title}</span>}
              {dossierKey && <kbd aria-hidden="true">{dossierKey}</kbd>}
            </button>
          </h2>
        ) : <h2 title={title}>{title}</h2>}
      </div>
      {/* Not in Ao Vivo, where a stray click would end the session. After the modes, so that a
          double click on Preparo does not land on it */}
      {!isLive && (
        <div className="session-exits">
          <button type="button" className="session-back" data-ui-sound="small" onClick={onClose}>
            <PiCaretLeftBold aria-hidden="true" />{t('session.investigations')}
          </button>
          <button type="button" data-ui-sound="small" onClick={onExit}>{t('common.mainMenu')}</button>
        </div>
      )}
      <p className="visually-hidden" role="status">
        {[
          isLive && isPaused && t('session.pausedStatus'), isVacuum && t('session.vacuumStatus'),
          isPushing && t('session.pushStatus'), isMicOpen && t('session.micStatus'), isDialogue && t('submix.dialogueStatus')
        ].filter(Boolean).join(' ')}
      </p>
      <p className="visually-hidden" role="status">{chaseStatus(chase)}</p>
      {/* Fixed width, so that nothing beside it moves. Away from the modes, where a stray click ends the session */}
      {isLive && (
        <button
          type="button"
          className={`session-pause ${isPaused ? 'is-paused' : ''}`}
          title={t(isPaused ? 'session.resumeTitle' : 'session.pauseTitle')}
          onClick={togglePause}
        >
          {isPaused ? <PiPlayFill aria-hidden="true" /> : <PiPauseFill aria-hidden="true" />}
          {t(isPaused ? 'session.resume' : 'session.pause')}
        </button>
      )}
      <SubmixControls onSaved={onSubmixSaved} />
      <div className="session-state">
        <GroupSanity />
        {!isLive && (
          <div className="session-signals">
            {isVacuum && (
              <button type="button" className="signal-vacuum" title={t('session.vacuumOffTitle')} aria-label={t('session.vacuumOffLabel')} onClick={() => turnOff(toggleVacuum)}>
                <PiSpeakerSlashFill aria-hidden="true" />{t('session.vacuumOn')}
              </button>
            )}
            {/* Never with the Vácuo, whose place it takes */}
            {isPushing && (
              <button type="button" className="signal-push" title={t('session.giveUpRoll')} aria-label={t('session.giveUpRollLabel')} onClick={() => turnOff(giveUpRoll)}>
                <PiDiceFiveFill aria-hidden="true" />{t('session.pushActive')}
              </button>
            )}
            {isTense({ level }) && (
              <button type="button" className={`signal-level is-${level}`} title={t('session.openTension')} aria-label={t('session.levelSignalLabel', { numeral: MYTHOS_NUMERALS[level] })} onClick={onOpenTension}>
                <PiGaugeFill aria-hidden="true" />{t('session.levelSignal', { numeral: MYTHOS_NUMERALS[level] })}
              </button>
            )}
            {isChasing && (
              <button type="button" className="signal-chase" title={t('session.openTension')} aria-label={t('session.chaseSignalLabel', { distance })} onClick={onOpenTension}>
                <PiPersonSimpleRunFill aria-hidden="true" />
                <span className="numeric">
                  <span className="signal-long">{t('session.chaseSignal')} (</span>
                  {t('chase.dist', { distance })}
                  <span className="signal-long">)</span>
                </span>
              </button>
            )}
            {isMicOpen && (
              <button type="button" className="signal-mic" title={t('session.closeMic')} aria-label={t('session.closeMicLabel')} onClick={() => turnOff(toggleMicrophone)}>
                <PiMicrophoneFill aria-hidden="true" />{t('session.micOpen')}
              </button>
            )}
            <DiscordSignal />
          </div>
        )}
        <MasterVolume onSaved={onVolumeSaved} />
      </div>
    </header>
  )
}

/** Only tells: the bot is stopped in the settings, where a stray click costs nothing. */
function DiscordSignal() {
  useLocale()
  const channel = useDiscordStore((s) => (s.status.state === 'streaming' ? s.status.current?.channelName : undefined))
  const isMuted = useDiscordStore((s) => s.status.isMuted)
  if (channel === undefined) return null
  const label = t(isMuted ? 'discord.signalMuted' : 'discord.signalLabel', { channel })
  return (
    <p className={`signal-discord ${isMuted ? 'is-muted' : ''}`} title={label}>
      {isMuted ? <PiSpeakerSlashFill aria-hidden="true" /> : <PiDiscordLogoFill aria-hidden="true" />}
      <span className="signal-long" aria-hidden="true">{t('discord.signal')}</span>
      <span className="visually-hidden">{label}</span>
    </p>
  )
}

function GroupSanity() {
  useLocale()
  const sanity = useInvestigatorsStore((s) => s.groupSanity)
  const threshold = useInvestigatorsStore((s) => s.groupThreshold)
  const mode = useInvestigatorsStore((s) => s.groupMode)
  const isScarred = useInvestigatorsStore((s) => hasGroupScar(s.investigators))

  return (
    <div className={`session-group is-${threshold}`} role="status">
      <p>
        {sanity === null ? t('session.nobody') : (
          <>{t(mode === 'worst' ? 'session.worst' : 'session.average')} <strong className="numeric">{sanity}</strong>, {thresholdLabel(threshold)}</>
        )}
      </p>
      <p className="session-scar">{isScarred && <><PiEarFill aria-hidden="true" />{t('session.scar')}</>}</p>
    </div>
  )
}
