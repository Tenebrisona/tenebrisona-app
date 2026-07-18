import { useEffect, useState, useSyncExternalStore } from 'react'
import { AssetPlayer } from '../../audio/AssetPlayer'
import { missingFileMessage } from '../../shared/missing-file'
import { useAudioStore } from '../../state/audio.store'
import { t } from '../../shared/i18n'

/** Why the last loop stopped by itself, until it plays again. It can break long after its click, with any tab open. */
export function useFailedLoop(): string | null {
  const [failure, setFailure] = useState<{ id: number; text: string } | null>(null)
  // Only that one: the session must not render again at each effect
  const isBack = useSyncExternalStore(AssetPlayer.subscribe, () => failure !== null && AssetPlayer.getPlayingIds().has(failure.id))

  useEffect(() => {
    let isOver = false
    const unsubscribe = AssetPlayer.onLoopFailed(({ id, title }) => {
      void useAudioStore.getState().checkFiles().then(() => {
        if (isOver) return
        const isMissing = useAudioStore.getState().assets.some((asset) => asset.id === id && asset.missing_flag === 1)
        setFailure({ id, text: isMissing ? missingFileMessage(title) : t('session.loopStopped', { title }) })
      })
    })
    return () => {
      isOver = true
      unsubscribe()
    }
  }, [])

  if (isBack) setFailure(null)
  return failure?.text ?? null
}
