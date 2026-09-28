import { useCallback, useEffect, useRef } from 'react'
import { useAudioStore } from '../../state/audio.store'

/**
 * The cover changes at once, so the editor keeps the one from before. Leaving
 * gives it back, unless `keep` was called: Cancel, Discard, Esc or the screen.
 */
export function useCoverEdit(assetId: number): () => Promise<void> {
  const isOpen = useRef(false)

  const end = useCallback(async (keep: boolean) => {
    if (!isOpen.current) return
    isOpen.current = false
    try {
      const cover = await window.api.endCoverEdit(assetId, keep)
      if (cover) useAudioStore.getState().updateAsset(assetId, cover)
    } catch (cause) {
      console.error('[Library]', cause)
    }
  }, [assetId])

  // Mounted twice in development: the main process takes the calls in order, and nothing changed between them
  useEffect(() => {
    isOpen.current = true
    window.api.beginCoverEdit(assetId).catch((cause) => console.error('[Library]', cause))
    return () => void end(false)
  }, [assetId, end])

  return useCallback(() => end(true), [end])
}
