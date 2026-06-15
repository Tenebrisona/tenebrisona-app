import { PiCaretLeftBold, PiDiceFiveFill, PiEarFill, PiGaugeFill, PiMicrophoneFill, PiPauseFill, PiPlayFill, PiSpeakerSlashFill } from 'react-icons/pi'
import { useAudioStore } from '../../state/audio.store'
import { hasGroupScar } from '../../state/group-sanity'
import { useInvestigatorsStore } from '../../state/investigators.store'
import { isTense } from '../../state/mythos-rules'
import { useMythosStore } from '../../state/mythos.store'
import { MYTHOS_LABELS, THRESHOLD_LABELS } from '../../shared/game-labels'
import { toggleVacuum } from '../mythos-meter/levels'
import MasterVolume from '../soundboard/MasterVolume'
import { toggleMicrophone, useVoice } from '../voice-modulator/voice'
import { changeSessionMode, togglePause, usePauseStore } from './session-mode'

type SessionHeaderProps = {
  title: string
  /** Back to the list of investigations. */
  onClose: () => void
  /** To the main menu; the investigation stays open. */
  onExit: () => void
  onOpenTension: () => void
  onVolumeSaved: (isSaved: boolean) => void
}

const giveUpRoll = () => useMythosStore.getState().dispatch({ type: 'push_ended', result: null })

/** A signal leaves with its state, and the focus goes to the open tab. */
function turnOff(action: () => void) {
  action()
  setTimeout(() => {
    if (document.activeElement === document.body) document.querySelector<HTMLElement>('.session-tabs [aria-selected="true"]')?.focus()
  })
}

/**
 * SessionHeader — the mode and everything that changes the sound of the table.
 * Ao Vivo has one row, whose parts never move; Preparo has the ways out and
 * what Ao Vivo shows in its columns.
 */
export default function SessionHeader({ title, onClose, onExit, onOpenTension, onVolumeSaved }: SessionHeaderProps) {
  const mode = useAudioStore((s) => s.sessionMode)
  const level = useMythosStore((s) => s.level)
  const isVacuum = useMythosStore((s) => s.isVacuum)
  const isPushing = useMythosStore((s) => s.isPushing)
  const isMicOpen = useVoice().mic === 'on'
  const isLive = mode === 'live'
  const isPaused = usePauseStore((s) => s.isPaused)

  return (
    <header className={`session-header ${isVacuum ? 'is-vacuum' : ''}`}>
      <div className="session-modes segments" role="group" aria-label="Modo da sessão">
        <button type="button" aria-pressed={!isLive} onClick={() => changeSessionMode('prep')}>Preparo</button>
        <button type="button" aria-pressed={isLive} onClick={() => changeSessionMode('live')}>Ao Vivo</button>
      </div>
      <div className="session-title">
        <h2 className={isLive && isVacuum ? 'visually-hidden' : ''} title={title}>{title}</h2>
        {isLive && isVacuum && <p className="session-vacuum" aria-hidden="true"><PiSpeakerSlashFill />Vácuo ativo</p>}
      </div>
      {/* Not in Ao Vivo, where a stray click would end the session. After the modes, so that a
          double click on Preparo does not land on it */}
      {!isLive && (
        <div className="session-exits">
          <button type="button" className="session-back" onClick={onClose}>
            <PiCaretLeftBold aria-hidden="true" />Investigações
          </button>
          <button type="button" onClick={onExit}>Menu principal</button>
        </div>
      )}
      <p className="visually-hidden" role="status">
        {[isLive && isPaused && 'Sessão pausada.', isVacuum && 'Vácuo ativo.', isPushing && 'Rolagem ativa.', isMicOpen && 'Microfone aberto.'].filter(Boolean).join(' ')}
      </p>
      {/* Fixed width, so that nothing beside it moves. Away from the modes, where a stray click ends the session */}
      {isLive && (
        <button
          type="button"
          className={`session-pause ${isPaused ? 'is-paused' : ''}`}
          title={isPaused ? 'Retomar a contagem do tempo de jogo' : 'Pausar a contagem do tempo de jogo; o som continua'}
          onClick={togglePause}
        >
          {isPaused ? <PiPlayFill aria-hidden="true" /> : <PiPauseFill aria-hidden="true" />}
          {isPaused ? 'Retomar' : 'Pausar'}
        </button>
      )}
      <div className="session-state">
        <GroupSanity />
        {!isLive && (
          <div className="session-signals">
            {isVacuum && (
              <button type="button" className="signal-vacuum" title="Desligar o Vácuo" aria-label="Vácuo ativo: desligar" onClick={() => turnOff(toggleVacuum)}>
                <PiSpeakerSlashFill aria-hidden="true" />Vácuo ativo
              </button>
            )}
            {/* Never with the Vácuo, whose place it takes */}
            {isPushing && (
              <button type="button" className="signal-push" title="Desistir da rolagem" aria-label="Rolagem ativa: desistir" onClick={() => turnOff(giveUpRoll)}>
                <PiDiceFiveFill aria-hidden="true" />Rolagem ativa
              </button>
            )}
            {isTense({ level }) && (
              <button type="button" className={`signal-level is-${level}`} title="Abrir a aba Tensão" aria-label={`Nível ${MYTHOS_LABELS[level].numeral}: abrir a aba Tensão`} onClick={onOpenTension}>
                <PiGaugeFill aria-hidden="true" />Nível {MYTHOS_LABELS[level].numeral}
              </button>
            )}
            {isMicOpen && (
              <button type="button" className="signal-mic" title="Fechar o microfone" aria-label="Microfone aberto: fechar" onClick={() => turnOff(toggleMicrophone)}>
                <PiMicrophoneFill aria-hidden="true" />Microfone aberto
              </button>
            )}
          </div>
        )}
        <MasterVolume onSaved={onVolumeSaved} />
      </div>
    </header>
  )
}

function GroupSanity() {
  const sanity = useInvestigatorsStore((s) => s.groupSanity)
  const threshold = useInvestigatorsStore((s) => s.groupThreshold)
  const mode = useInvestigatorsStore((s) => s.groupMode)
  const isScarred = useInvestigatorsStore((s) => hasGroupScar(s.investigators))

  return (
    <div className={`session-group is-${threshold}`} role="status">
      <p>
        {sanity === null ? 'Ninguém em jogo' : (
          <>{mode === 'worst' ? 'Pior' : 'Média'} <strong className="numeric">{sanity}</strong>, {THRESHOLD_LABELS[threshold]}</>
        )}
      </p>
      <p className="session-scar">{isScarred && <><PiEarFill aria-hidden="true" />Cicatriz sonora</>}</p>
    </div>
  )
}
