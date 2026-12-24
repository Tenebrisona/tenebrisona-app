import { Fragment } from 'react'
import { usePlayingIds } from '../../audio/usePlayingIds'
import { findCompatibleMusic, harmonyLabel } from '../../shared/harmony'
import { selectLibrary, useAudioStore } from '../../state/audio.store'
import { affinityOf, byAffinity } from '../../state/mythos-rules'
import { useMythosStore } from '../../state/mythos.store'
import { MYTHOS_NUMERALS } from '../../shared/game-labels'
import { t } from '../../shared/i18n'
import { useLocale } from '../../shared/i18n/use-locale'
import type { Asset } from '../../shared/types/investigation.types'

const SHOWN = 4

/**
 * Which music can follow the one that is playing without a clash, the ones of the
 * level of the Meter first. With nothing in a key on, the ones of the level.
 */
export default function CompatibleMusic() {
  useLocale()
  const playingIds = usePlayingIds()
  const assets = useAudioStore((s) => s.assets)
  const level = useMythosStore((s) => s.level)
  // During a crossfade two are on: the last one started stays
  const playing = [...playingIds]
    .map((id) => assets.find((asset) => asset.id === id))
    .filter((asset) => asset?.type === 'music')
    .at(-1)

  if (!playing?.key) {
    const ofLevel = selectLibrary(assets)
      .filter((asset) => asset.type === 'music' && asset.mythos_affinity === affinityOf(level) && !playingIds.has(asset.id))
    if (ofLevel.length === 0) return null
    return (
      <p className="mythos-compatible">
        {t('editor.card.levelMusic', { level: MYTHOS_NUMERALS[level] })}
        <Titles music={ofLevel} />.
      </p>
    )
  }

  const matches = byAffinity(findCompatibleMusic(playing, selectLibrary(assets)), level)
  return (
    <p className="mythos-compatible">
      {t(matches.length === 0 ? 'mythos.noCompatible' : 'mythos.compatible')}
      {playing.title} ({harmonyLabel(playing)})
      {matches.length > 0 && (
        <>
          : <Titles music={matches} badge={level} />
        </>
      )}
      .
    </p>
  )
}

/** The first titles, and how many more. `badge` marks the ones that go with that level. */
function Titles({ music, badge }: { music: Asset[]; badge?: 1 | 2 | 3 }) {
  const rest = music.length - SHOWN
  return (
    <>
      {music.slice(0, SHOWN).map(({ id, title, mythos_affinity }, index) => (
        <Fragment key={id}>
          {index > 0 && ', '}
          <strong>{title}</strong>
          {badge && mythos_affinity === affinityOf(badge) && (
            <> <span className="badge">{t('editor.card.levelMatch', { level: MYTHOS_NUMERALS[badge] })}</span></>
          )}
        </Fragment>
      ))}
      {rest > 0 && t('mythos.andMore', { count: rest })}
    </>
  )
}
