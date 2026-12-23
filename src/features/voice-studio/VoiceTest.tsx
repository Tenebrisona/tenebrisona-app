import { useSyncExternalStore } from 'react'
import { PiMicrophoneFill, PiMicrophoneSlashFill, PiPlayFill, PiRecordFill, PiStopFill } from 'react-icons/pi'
import { VoiceModulator } from '../../audio/VoiceModulator'
import type { VoiceState } from '../../audio/VoiceModulator'
import { TAKE_SECONDS } from '../../audio/voice-take'
import Meter from './Meter'

const readInput = () => VoiceModulator.readInputDb()
const readOutput = () => VoiceModulator.readOutputLufs()

/** One line, always there, so that nothing below moves. */
function describe({ mic, take }: VoiceState): { text: string; isProblem?: boolean } {
  if (mic === 'failed') {
    return { text: 'O microfone não abriu ou foi desligado. Confira se ele está conectado e liberado no Windows.', isProblem: true }
  }
  if (take === 'recording') return { text: `Fale agora. O microfone fecha sozinho em ${TAKE_SECONDS} segundos.` }
  if (mic === 'on') return { text: 'A voz sai transformada pelas caixas. Se apitar, use fones ou grave um trecho.' }
  switch (take) {
    case 'preparing': return { text: 'Preparando a gravação…' }
    case 'playing': return { text: 'A gravação repete com o microfone fechado. Mexa nos controles e ouça a diferença.' }
    case 'stopped': return { text: 'A gravação some ao sair daqui. Ela não vai para o disco.' }
    case 'silent': return { text: 'Não chegou som do microfone. Confira o dispositivo de entrada no Windows e grave de novo.', isProblem: true }
    case 'failed': return { text: 'Não foi possível gravar. Tente de novo.', isProblem: true }
    default: return { text: 'Fale ao vivo ou grave um trecho para ouvir esta voz.' }
  }
}

export default function VoiceTest() {
  const state = useSyncExternalStore(VoiceModulator.subscribe, VoiceModulator.getState)
  const { mic, take } = state
  const isRecording = take === 'recording'
  const isLive = mic === 'on' && !isRecording
  const isPlaying = take === 'playing'
  const hasTake = isPlaying || take === 'stopped'
  const { text, isProblem } = describe(state)

  return (
    <section className="studio-test" aria-label="Testar a voz">
      <div className="studio-test-buttons">
        <button
          type="button"
          className={isLive ? 'is-live-mic' : ''}
          aria-pressed={isLive}
          disabled={mic === 'starting' || isRecording}
          onClick={() => (isLive ? VoiceModulator.stop() : void VoiceModulator.start())}
        >
          {isLive ? <PiMicrophoneFill aria-hidden="true" /> : <PiMicrophoneSlashFill aria-hidden="true" />}
          {isLive ? 'Microfone aberto' : 'Falar ao vivo'}
        </button>
        <button
          type="button"
          className={isRecording ? 'is-live-mic' : ''}
          disabled={mic === 'starting' || take === 'preparing'}
          onClick={() => (isRecording ? VoiceModulator.finishTake() : void VoiceModulator.recordTake())}
        >
          {isRecording ? <PiStopFill aria-hidden="true" /> : <PiRecordFill aria-hidden="true" />}
          {isRecording ? 'Terminar gravação' : `Gravar ${TAKE_SECONDS} segundos`}
        </button>
        <button
          type="button"
          aria-pressed={isPlaying}
          disabled={!hasTake || mic === 'on' || mic === 'starting'}
          onClick={() => (isPlaying ? VoiceModulator.stopTake() : VoiceModulator.playTake())}
        >
          {isPlaying ? <PiStopFill aria-hidden="true" /> : <PiPlayFill aria-hidden="true" />}
          {isPlaying ? 'Parar gravação' : 'Ouvir gravação'}
        </button>
      </div>
      <div className="studio-meters">
        <Meter label="Entrada" read={readInput} isOn={mic === 'on'} unit="dB" min={-65} max={-10} />
        <Meter label="Saída" read={readOutput} isOn={isLive || isPlaying} unit="LUFS" min={-45} max={-5} />
      </div>
      <p className={isProblem ? 'studio-problem' : 'hint'} role="status">{text}</p>
    </section>
  )
}
