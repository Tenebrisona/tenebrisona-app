import { useSyncExternalStore } from 'react'
import { VoiceModulator } from '../../audio/VoiceModulator'
import type { VoiceState } from '../../audio/VoiceModulator'

export const MIC_FAILED =
  'O microfone não abriu ou foi desligado. Confira se ele está conectado e liberado nas configurações do sistema.'

export function useVoice(): VoiceState {
  return useSyncExternalStore(VoiceModulator.subscribe, VoiceModulator.getState)
}

export function toggleMicrophone(): void {
  const { mic } = VoiceModulator.getState()
  if (mic === 'on' || mic === 'starting') VoiceModulator.stop()
  else void VoiceModulator.start()
}
