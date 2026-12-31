import { useEffect, useState } from 'react'
import { slotOf } from '../../audio/native-sound-slots'
import { boutLabel } from '../../shared/game-labels'
import { t } from '../../shared/i18n'
import { useLocale } from '../../shared/i18n/use-locale'
import { SHOCK_KINDS, SHOCK_SLOTS } from '../../shared/psychological'
import type { ShockKind, StingerPoolId } from '../../shared/psychological'
import type { AssetUsage } from '../../shared/types/ipc'
import type { BoutKind } from '../../shared/types/sanity.types'
import './usage.css'

const isShock = (pool: StingerPoolId): pool is ShockKind => (SHOCK_KINDS as readonly string[]).includes(pool)
const poolName = (pool: StingerPoolId) => (isShock(pool) ? slotOf(SHOCK_SLOTS[pool]).name : boutLabel(pool as BoutKind))

function places({ playlists, scenes, soundboards, chases, nativeSlots, psychologicalPools, boutMusic }: AssetUsage): [key: string, text: string][] {
  return [
    ...playlists.map(({ id, name, investigation }): [string, string] => [`playlist-${id}`, t('library.row.usagePlaylist', { name, investigation })]),
    ...scenes.map(({ id, name, investigation }): [string, string] => [`scene-${id}`, t('library.row.usageScene', { name, investigation })]),
    ...soundboards.map(({ id, title }): [string, string] => [`soundboard-${id}`, t('library.row.usageSoundboard', { investigation: title })]),
    ...chases.map(({ id, title }): [string, string] => [`chase-${id}`, t('library.row.usageChase', { investigation: title })]),
    ...nativeSlots.map((slot): [string, string] => [slot, t('library.row.usageSlot', { name: slotOf(slot).name })]),
    ...psychologicalPools.map((pool): [string, string] => [pool, t('library.row.usagePool', { name: poolName(pool) })]),
    ...boutMusic.map((kind): [string, string] => [`music-${kind}`, t('library.row.usageBoutMusic', { name: boutLabel(kind) })])
  ]
}

/** Every playlist, scene and effect that would lose this sound. */
export default function AssetUsageList({ assetId }: { assetId: number }) {
  useLocale()
  const [answer, setAnswer] = useState<{ assetId: number; usage: AssetUsage | null } | null>(null)

  useEffect(() => {
    let isCurrent = true
    window.api.getAssetUsage(assetId).then(
      (usage) => isCurrent && setAnswer({ assetId, usage }),
      (cause: unknown) => {
        console.error('[Library]', cause)
        if (isCurrent) setAnswer({ assetId, usage: null })
      }
    )
    return () => {
      isCurrent = false
    }
  }, [assetId])

  const current = answer?.assetId === assetId ? answer : null
  const list = current?.usage ? places(current.usage) : []

  return (
    <div className="asset-usage">
      <h4>{t('library.row.usageTitle')}</h4>
      {!current ? (
        <p className="hint" role="status">{t('library.row.usageLoading')}</p>
      ) : !current.usage ? (
        <p className="message is-error" role="alert">{t('library.row.usageFailed')}</p>
      ) : list.length === 0 ? (
        <p className="hint">{t('library.row.usageNone')}</p>
      ) : (
        <ul>
          {list.map(([key, text]) => <li key={key}>{text}</li>)}
        </ul>
      )}
    </div>
  )
}
