import { useEffect, useMemo } from 'react'
import { VoiceModulator } from './VoiceModulator'
import { customVoiceId, toVoice } from './voice-presets'
import type { Voice } from './voice-presets'
import { useVoicesStore } from '../state/voices.store'

// Here and not in a component: a voice deleted with the panel closed must also leave the microphone
useVoicesStore.subscribe(({ voices }, previous) => {
  if (voices !== previous.voices) VoiceModulator.setCustomVoices(voices)
})

/** The voices that the Keeper created, read again when a screen that shows them opens. */
export function useVoiceLibrary(): Voice[] {
  const voices = useVoicesStore((s) => s.voices)
  useEffect(() => void useVoicesStore.getState().load(), [])
  return useMemo(() => voices.map((voice) => toVoice(customVoiceId(voice.id), voice)), [voices])
}
