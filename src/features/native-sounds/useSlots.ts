import { useCallback, useMemo, useState, useSyncExternalStore } from 'react'
import { NativeSoundPreview } from '../../audio/NativeSoundPreview'
import { NativeSounds } from '../../audio/NativeSounds'
import { t } from '../../shared/i18n'
import { useLocale } from '../../shared/i18n/use-locale'
import type { NativeSoundId, NativeSoundUpdate } from '../../shared/native-sounds'
import { useAudioStore } from '../../state/audio.store'
import { useNativeSoundsStore } from '../../state/native-sounds.store'

/** What both pages of effects need to show and change their slots. */
export function useSlots() {
  const locale = useLocale()
  const { configs, status, load, update, reset } = useNativeSoundsStore()
  const assets = useAudioStore((s) => s.assets)
  const problems = useSyncExternalStore(NativeSounds.subscribeProblems, NativeSounds.getProblems)
  const playing = useSyncExternalStore(NativeSoundPreview.subscribe, NativeSoundPreview.getPlaying)
  const [error, setError] = useState<string | null>(null)

  /** By title. Also the ones that are not in the library. */
  const files = useMemo(() => {
    const collator = new Intl.Collator(locale, { numeric: true, sensitivity: 'base' })
    return assets.filter(({ file_path }) => file_path !== null).sort((a, b) => collator.compare(a.title, b.title) || a.id - b.id)
  }, [assets, locale])

  const change = useCallback(async (id: NativeSoundId, data: NativeSoundUpdate) => {
    try {
      await update(id, data)
      setError(null)
    } catch (cause) {
      console.error('[NativeSounds]', cause)
      setError(t('nativeSounds.saveFailed'))
    }
  }, [update])

  const listen = useCallback((id: NativeSoundId) => {
    if (NativeSoundPreview.getPlaying() === id) NativeSoundPreview.stop()
    else void NativeSoundPreview.play(id)
  }, [])

  return { configs, status, load, reset, files, problems, playing, error, setError, change, listen }
}
