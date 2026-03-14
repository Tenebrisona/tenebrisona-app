import { useEffect, useRef } from 'react'
import { useInvestigatorsStore } from '../../state/investigators.store'
import { SanityDistortion } from '../../audio/SanityDistortion'
import type { SanityThreshold } from '../../shared/types/audio.types'

/** Applies the group's sanity threshold to the audio engine. */
export function useSanityReactor() {
  const groupThreshold = useInvestigatorsStore((s) => s.groupThreshold)
  const prevThreshold = useRef<SanityThreshold | null>(null)

  useEffect(() => {
    if (prevThreshold.current === groupThreshold) return
    prevThreshold.current = groupThreshold
    SanityDistortion.applyThreshold(groupThreshold)
  }, [groupThreshold])
}
