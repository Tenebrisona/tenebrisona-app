import { useEffect, useSyncExternalStore } from 'react'
import type { KeyboardEvent } from 'react'
import { PiMicrophoneFill, PiMicrophoneSlashFill, PiPlayFill, PiRecordFill, PiStopFill } from 'react-icons/pi'
import { VoiceModulator } from '../../audio/VoiceModulator'
import type { VoiceState } from '../../audio/VoiceModulator'
import { TAKE_SECONDS } from '../../audio/voice-take'
import { t } from '../../shared/i18n'
import { useLocale } from '../../shared/i18n/use-locale'
import { COMPARE_KEY, isShortcutPress, keyLabel } from '../../shared/shortcuts'
import { useShortcutsStore } from '../../state/shortcuts.store'
import Meter from './Meter'

const readInput = () => VoiceModulator.readInputDb()
const readOutput = () => VoiceModulator.readOutputLufs()

/** One line, always there, so that nothing below moves. */
function describe({ mic, take, isTakeClean }: VoiceState): { text: string; isProblem?: boolean } {
  if (mic === 'failed') {
    return { text: t('voiceStudio.micFailed'), isProblem: true }
  }
  if (take === 'recording') return { text: t('voiceStudio.recording', { seconds: TAKE_SECONDS }) }
  if (mic === 'on') return { text: t('voiceStudio.micOn') }
  switch (take) {
    case 'preparing': return { text: t('voiceStudio.preparing') }
    case 'playing': return { text: t(isTakeClean ? 'voiceStudio.playingClean' : 'voiceStudio.playing') }
    case 'stopped': return { text: t('voiceStudio.stopped') }
    case 'silent': return { text: t('voiceStudio.silent'), isProblem: true }
    case 'failed': return { text: t('voiceStudio.recordFailed'), isProblem: true }
    default: return { text: t('voiceStudio.idle') }
  }
}

export default function VoiceTest() {
  useLocale()
  const state = useSyncExternalStore(VoiceModulator.subscribe, VoiceModulator.getState)
  const { mic, take, isTakeClean } = state
  const isRecording = take === 'recording'
  const isLive = mic === 'on' && !isRecording
  const isPlaying = take === 'playing'
  const hasTake = isPlaying || take === 'stopped'
  const { text, isProblem } = describe(state)
  // Not disabled, but refused: the focus would be lost on the button that was just pressed
  const canTalk = mic !== 'starting' && !isRecording
  const canRecord = mic !== 'starting' && take !== 'preparing'
  const canPlay = hasTake && mic !== 'on' && mic !== 'starting'

  const { mode, load } = useShortcutsStore()
  const compareKey = keyLabel(COMPARE_KEY, mode)
  useEffect(() => void load(), [load])
  const compareByKey = (event: KeyboardEvent) => {
    if (event.key.toUpperCase() !== COMPARE_KEY || event.repeat || !isShortcutPress(event, mode)) return
    if (canPlay) VoiceModulator.setTakeClean(!isTakeClean)
  }

  return (
    <section className="studio-test" aria-label={t('voiceStudio.test')} onKeyDown={compareByKey}>
      <div className="studio-test-buttons">
        <button
          type="button"
          className={isLive ? 'is-live-mic' : ''}
          aria-pressed={isLive}
          aria-disabled={!canTalk}
          onClick={() => canTalk && (isLive ? VoiceModulator.stop() : void VoiceModulator.start())}
        >
          {isLive ? <PiMicrophoneFill aria-hidden="true" /> : <PiMicrophoneSlashFill aria-hidden="true" />}
          {isLive ? t('voiceStudio.micOpen') : t('voiceStudio.speakLive')}
        </button>
        <button
          type="button"
          className={isRecording ? 'is-live-mic' : ''}
          aria-disabled={!canRecord}
          onClick={() => canRecord && (isRecording ? VoiceModulator.finishTake() : void VoiceModulator.recordTake())}
        >
          {isRecording ? <PiStopFill aria-hidden="true" /> : <PiRecordFill aria-hidden="true" />}
          {isRecording ? t('voiceStudio.endRecording') : t('voiceStudio.record', { seconds: TAKE_SECONDS })}
        </button>
        <button
          type="button"
          aria-pressed={isPlaying}
          aria-disabled={!canPlay}
          onClick={() => canPlay && (isPlaying ? VoiceModulator.stopTake() : VoiceModulator.playTake())}
        >
          {isPlaying ? <PiStopFill aria-hidden="true" /> : <PiPlayFill aria-hidden="true" />}
          {isPlaying ? t('voiceStudio.stopPlayback') : t('voiceStudio.play')}
        </button>
      </div>
      <div className="studio-compare">
        <div className="segments" role="group" aria-label={t('voiceStudio.compare')}>
          {[true, false].map((isClean) => (
            <button
              key={String(isClean)}
              type="button"
              aria-pressed={isTakeClean === isClean}
              aria-disabled={!canPlay}
              aria-keyshortcuts={compareKey}
              onClick={() => canPlay && VoiceModulator.setTakeClean(isClean)}
            >
              {t(isClean ? 'voiceStudio.clean' : 'voiceStudio.modulated')}
            </button>
          ))}
        </div>
        {compareKey && <span className="studio-compare-key" aria-hidden="true"><kbd>{compareKey}</kbd> {t('voiceStudio.compareKey')}</span>}
      </div>
      <div className="studio-meters">
        <Meter label={t('voiceStudio.input')} read={readInput} isOn={mic === 'on'} unit="dB" min={-65} max={-10} />
        <Meter label={t('voiceStudio.output')} read={readOutput} isOn={isLive || isPlaying} unit="LUFS" min={-45} max={-5} />
      </div>
      <p className={isProblem ? 'studio-problem' : 'hint'} role="status">{text}</p>
    </section>
  )
}
