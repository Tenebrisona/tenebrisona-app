import { usePlayingIds } from '../../audio/usePlayingIds'
import { findCompatibleMusic, harmonyLabel } from '../../shared/harmony'
import { selectLibrary, useAudioStore } from '../../state/audio.store'
import { t } from '../../shared/i18n'
import { useLocale } from '../../shared/i18n/use-locale'

const SHOWN = 4

/** Which music can follow the one that is playing without a clash. */
export default function CompatibleMusic() {
  useLocale()
  const playingIds = usePlayingIds()
  const assets = useAudioStore((s) => s.assets)
  // During a crossfade two are on: the last one started stays
  const playing = [...playingIds]
    .map((id) => assets.find((asset) => asset.id === id))
    .filter((asset) => asset?.type === 'music')
    .at(-1)
  if (!playing?.key) return null

  const matches = findCompatibleMusic(playing, selectLibrary(assets))
  const rest = matches.length - SHOWN
  return (
    <p className="mythos-compatible">
      {t(matches.length === 0 ? 'mythos.noCompatible' : 'mythos.compatible')}
      {playing.title} ({harmonyLabel(playing)})
      {matches.length > 0 && (
        <>
          : <strong>{matches.slice(0, SHOWN).map(({ title }) => title).join(', ')}</strong>
          {rest > 0 && t('mythos.andMore', { count: rest })}
        </>
      )}
      .
    </p>
  )
}
