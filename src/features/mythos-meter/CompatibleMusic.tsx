import { usePlayingIds } from '../../audio/usePlayingIds'
import { findCompatibleMusic, harmonyLabel } from '../../shared/harmony'
import { useAudioStore } from '../../state/audio.store'

const SHOWN = 4

/** Which music can follow the one that is playing without a clash. */
export default function CompatibleMusic() {
  const playingIds = usePlayingIds()
  const assets = useAudioStore((s) => s.assets)
  // During a crossfade two are on: the last one started stays
  const playing = [...playingIds]
    .map((id) => assets.find((asset) => asset.id === id))
    .filter((asset) => asset?.type === 'music')
    .at(-1)
  if (!playing?.key) return null

  const matches = findCompatibleMusic(playing, assets)
  const rest = matches.length - SHOWN
  return (
    <p className="mythos-compatible">
      {matches.length === 0 ? 'Nenhuma outra música da biblioteca combina com ' : 'Combinam com '}
      {playing.title} ({harmonyLabel(playing)})
      {matches.length > 0 && (
        <>
          : <strong>{matches.slice(0, SHOWN).map(({ title }) => title).join(', ')}</strong>
          {rest > 0 && ` e mais ${rest}`}
        </>
      )}
      .
    </p>
  )
}
