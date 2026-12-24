import { useCallback, useEffect, useRef, useState } from 'react'
import { AssetPreview } from '../../audio/AssetPreview'
import type { Asset } from '../../shared/types/investigation.types'

/** AssetPreview does not tell when a sound ends, so it is asked. */
const ENDED_CHECK_MS = 200

/** Listening to one sound of the list at a time, with its cut, volume and sound. It stops when the list leaves. */
export function useRowPreview(onError: (asset: Asset) => void) {
  const [playing, setPlaying] = useState<{ id: number; isHeard: boolean } | null>(null)
  const current = useRef<number | null>(null)
  /** A newer play or stop leaves an older one without effect. */
  const turn = useRef(0)

  const reset = useCallback(() => {
    current.current = null
    setPlaying(null)
  }, [])

  const stop = useCallback(() => {
    turn.current++
    if (current.current === null) return
    AssetPreview.close()
    reset()
  }, [reset])

  const toggle = useCallback(async (asset: Asset) => {
    const isOn = current.current === asset.id
    stop()
    if (isOn) return
    const mine = ++turn.current
    current.current = asset.id
    setPlaying({ id: asset.id, isHeard: false })
    AssetPreview.close()
    try {
      await AssetPreview.play(asset)
      if (turn.current === mine) setPlaying({ id: asset.id, isHeard: true })
    } catch (cause) {
      console.error('[Library]', cause)
      if (turn.current !== mine) return
      reset()
      onError(asset)
    }
  }, [stop, reset, onError])

  useEffect(() => {
    if (!playing?.isHeard) return
    const timer = setInterval(() => {
      if (AssetPreview.position() === null) reset()
    }, ENDED_CHECK_MS)
    return () => clearInterval(timer)
  }, [playing, reset])

  useEffect(() => () => stop(), [stop])

  return { playingId: playing?.id ?? null, toggle, stop }
}
