import { memo } from 'react'
import { PiPencilSimpleFill, PiTrashFill } from 'react-icons/pi'
import type { KeyRelation } from '../../shared/harmony'
import { t } from '../../shared/i18n'
import { useLocale } from '../../shared/i18n/use-locale'
import { isTrimmed } from '../../shared/trim'
import type { Asset } from '../../shared/types/investigation.types'
import MissingBadge from '../../shared/ui/missing-badge/missing-badge'
import VolumeSlider from '../../shared/ui/volume-slider/volume-slider'
import HarmonyCells from './HarmonyCells'
import SoundCover from './SoundCover'
import { cutLabel, isEffect, typeLabel } from './sounds'

type SoundRowProps = {
  asset: Asset
  /** Its place in the whole list, from 1: most rows are not in the page. */
  position: number
  count: number
  /** Room of the rows left out just before this one. */
  gap: number
  /** Set while the list shows what fits with another music. */
  relation?: KeyRelation | null
  isFound: boolean
  /** A search for files is under way. Only the missing sounds are told. */
  isSearching: boolean
  onRelink: (id: number) => void
  onEdit: (asset: Asset) => void
  onRemove: (asset: Asset) => void
  onMatch: (asset: Asset) => void
  onVolume: (asset: Asset, volume: number) => void
}

/** Memoized: dragging one volume must not draw the whole library again. */
export default memo(function SoundRow({ asset, position, count, gap, relation, isFound, isSearching, onRelink, onEdit, onRemove, onMatch, onVolume }: SoundRowProps) {
  useLocale()
  const { title, type, tags } = asset
  return (
    <li
      data-sound={asset.id}
      className={isFound ? 'is-found' : undefined}
      style={gap > 0 ? { marginTop: gap } : undefined}
      aria-posinset={position}
      aria-setsize={count}
    >
      <SoundCover asset={asset} />
      <div className="library-title">
        <span>{title}</span>
        {relation && <span className="badge">{t(`library.relation.${relation}`)}</span>}
        {isTrimmed(asset) && <span className="badge">{cutLabel(asset)}</span>}
        {asset.missing_flag === 1 && (
          <>
            <MissingBadge />
            <button
              type="button"
              className="relink-button"
              data-control="relink"
              aria-label={t('library.findFileOf', { title })}
              disabled={isSearching}
              onClick={() => onRelink(asset.id)}
            >
              {t('library.findFile')}
            </button>
          </>
        )}
      </div>
      <div className="library-facts">
        <span className="badge">{typeLabel(type)}</span>
        {!isEffect(type) && <HarmonyCells asset={asset} onMatch={onMatch} />}
        {isEffect(type) && tags.length > 0 && (
          <ul className="library-wide-cell" aria-label={t('library.tags')}>
            {tags.map((tag) => <li key={tag} className="badge library-tag">{tag}</li>)}
          </ul>
        )}
      </div>
      <VolumeSlider label={t('library.volumeOf', { title })} value={asset.volume} onChange={(volume) => onVolume(asset, volume)} />
      <div className="library-row-actions">
        <button type="button" className="is-quiet" data-control="edit" aria-label={t('library.editOf', { title })} title={t('library.edit')} onClick={() => onEdit(asset)}>
          <PiPencilSimpleFill aria-hidden="true" />
          <span>{t('library.edit')}</span>
        </button>
        <button
          type="button"
          className="is-quiet is-danger"
          data-control="remove"
          aria-label={t('library.removeOf', { title })}
          title={t('library.remove')}
          onClick={() => onRemove(asset)}
        >
          <PiTrashFill aria-hidden="true" />
          <span>{t('library.remove')}</span>
        </button>
      </div>
    </li>
  )
})
