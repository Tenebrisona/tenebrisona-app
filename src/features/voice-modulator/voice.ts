import { useSyncExternalStore } from 'react'
import { create } from 'zustand'
import { saveVoiceDucking } from '../../audio/voice-ducking.store'
import { VoiceModulator } from '../../audio/VoiceModulator'
import type { VoiceState } from '../../audio/VoiceModulator'

export const MIC_FAILED =
  'O microfone não abriu ou foi desligado. Confira se ele está conectado e liberado nas configurações do sistema.'

export const DUCKING_NOT_SAVED = 'A escolha está valendo, mas não foi salva. Ao reabrir o app, volta a anterior.'

/** Here, and not in the button: in Ao Vivo the session is what says it. */
export const useDuckingSaveStore = create(() => ({ hasFailed: false }))

export function setDucking(enabled: boolean): void {
  saveVoiceDucking({ enabled }).then(
    () => useDuckingSaveStore.setState({ hasFailed: false }),
    (cause: unknown) => {
      console.error('[DuckingToggle]', cause)
      useDuckingSaveStore.setState({ hasFailed: true })
    }
  )
}

export function useVoice(): VoiceState {
  return useSyncExternalStore(VoiceModulator.subscribe, VoiceModulator.getState)
}

export function toggleMicrophone(): void {
  const { mic } = VoiceModulator.getState()
  if (mic === 'on' || mic === 'starting') VoiceModulator.stop()
  else void VoiceModulator.start()
}
