import { Fragment, useState } from 'react'
import { PiPlayFill } from 'react-icons/pi'
import { AssetPlayer } from '../../audio/AssetPlayer'
import { usePlayingIds } from '../../audio/usePlayingIds'
import { findCompatibleMusic, harmonyLabel } from '../../shared/harmony'
import { selectLibrary, useAudioStore } from '../../state/audio.store'
import { affinityOf, byAffinity } from '../../state/mythos-rules'
import { useMythosStore } from '../../state/mythos.store'
import { MYTHOS_NUMERALS } from '../../shared/game-labels'
import { missingFileMessage } from '../../shared/missing-file'
import { useSessionLog } from '../investigations/useSessionLog'
import { t } from '../../shared/i18n'
import { useLocale } from '../../shared/i18n/use-locale'
import type { Asset } from '../../shared/types/investigation.types'

const SHOWN = 4

/**
 * Which music can follow the one that is playing without a clash, the ones of the
 * level of the Meter first. With nothing in a key on, the ones of the level. One click
 * plays it in the place of the current one.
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
  const checkFiles = useAudioStore((s) => s.checkFiles)
  const { log } = useSessionLog()
  const [error, setError] = useState<string | null>(null)
  const rest = music.length - SHOWN

  const play = async (asset: Asset) => {
    setError(null)
    const askedAt = new Date()
    try {
      if (await AssetPlayer.startLoop(asset)) log('track_played', { assetId: asset.id, title: asset.title }, askedAt)
    } catch (cause) {
      console.error('[CompatibleMusic]', cause)
      await checkFiles()
      const isMissing = useAudioStore.getState().assets.some(({ id, missing_flag }) => id === asset.id && missing_flag === 1)
      setError(isMissing ? missingFileMessage(asset.title) : t('sounds.playFailed', { title: asset.title }))
    }
  }

  return (
    <>
      {music.slice(0, SHOWN).map((asset, index) => (
        <Fragment key={asset.id}>
          {index > 0 && ', '}
          <button type="button" className="mythos-suggestion" aria-label={t('sounds.playNamed', { name: asset.title })} onClick={() => void play(asset)}>
            <PiPlayFill aria-hidden="true" />{asset.title}
          </button>
          {badge && asset.mythos_affinity === affinityOf(badge) && (
            <> <span className="badge">{t('editor.card.levelMatch', { level: MYTHOS_NUMERALS[badge] })}</span></>
          )}
        </Fragment>
      ))}
      {rest > 0 && t('mythos.andMore', { count: rest })}
      {error && <span className="message is-error" role="alert">{error}</span>}
    </>
  )
}
