import { memo } from 'react'
import {
  PiCheckBold, PiNoteFill, PiPencilSimpleFill, PiPlayFill, PiSlidersHorizontalFill, PiStarBold, PiStarFill, PiStopFill, PiTrashFill
} from 'react-icons/pi'
import { AssetPreview } from '../../audio/AssetPreview'
import type { KeyRelation } from '../../shared/harmony'
import { t } from '../../shared/i18n'
import { useLocale } from '../../shared/i18n/use-locale'
import { hasTag } from '../../shared/tags'
import { isTrimmed } from '../../shared/trim'
import type { Asset } from '../../shared/types/investigation.types'
import MissingBadge from '../../shared/ui/missing-badge/missing-badge'
import PlaybackRing from '../../shared/ui/playback-ring/PlaybackRing'
import VolumeSlider from '../../shared/ui/volume-slider/volume-slider'
import HarmonyCells from './HarmonyCells'
import SoundCover from './SoundCover'
import { formatTime } from '../../shared/format-time'
import { cutLabel, hasSoundShaping, isEffect, typeLabel } from '../../shared/sounds'
import './rows.css'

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
  isSelected: boolean
  isPlaying: boolean
  /** The tags of the filter. */
  activeTags: readonly string[]
  onRelink: (id: number) => void
  onEdit: (asset: Asset) => void
  onRemove: (asset: Asset) => void
  onMatch: (asset: Asset) => void
  onVolume: (asset: Asset, volume: number) => void
  /** With `isRange`, everything from the row clicked before. */
  onSelect: (asset: Asset, isRange: boolean) => void
  onPlay: (asset: Asset) => void
  onFavorite: (asset: Asset) => void
  onTag: (tag: string) => void
}

/** Memoized: dragging one volume must not draw the whole library again. */
export default memo(function SoundRow(props: SoundRowProps) {
  const { asset, position, count, gap, relation, isFound, isSearching, isSelected, isPlaying, activeTags } = props
  const { onRelink, onEdit, onRemove, onMatch, onVolume, onSelect, onPlay, onFavorite, onTag } = props
  useLocale()
  const { title, type, tags, duration_ms } = asset
  const isMissing = asset.missing_flag === 1
  const tagList = tags.length > 0 && (
    <ul className={isEffect(type) ? 'library-wide-cell' : 'library-title-tags'} aria-label={t('library.tags')}>
      {tags.map((tag) => (
        <li key={tag}>
          <button
            type="button"
            className="library-tag-button"
            data-control="tag"
            aria-pressed={hasTag({ tags: [...activeTags] }, tag)}
            title={t('library.row.tag', { tag })}
            onClick={() => onTag(tag)}
          >
            <span className="badge library-tag">{tag}</span>
          </button>
        </li>
      ))}
    </ul>
  )
  return (
    <li
      data-sound={asset.id}
      className={`library-row ${isFound ? 'is-found' : ''} ${isSelected ? 'is-selected' : ''}`}
      style={gap > 0 ? { marginTop: gap } : undefined}
      aria-posinset={position}
      aria-setsize={count}
    >
      {/* A button, and not a checkbox: the arrows go on to the next row from it */}
      <button
        type="button"
        role="checkbox"
        className="library-row-select"
        data-control="select"
        aria-checked={isSelected}
        aria-label={t('library.row.select', { title })}
        onClick={(e) => onSelect(asset, e.shiftKey)}
      >
        <span aria-hidden="true">{isSelected && <PiCheckBold />}</span>
      </button>
      <button
        type="button"
        className={`library-row-play ${isPlaying ? 'is-playing' : ''}`}
        data-control="play"
        aria-label={t(isPlaying ? 'library.row.stop' : 'library.row.listen', { title })}
        disabled={isMissing && !isPlaying}
        onClick={() => onPlay(asset)}
      >
        <SoundCover asset={asset} />
        {isPlaying ? <PiStopFill aria-hidden="true" /> : <PiPlayFill aria-hidden="true" />}
        {isPlaying && <PlaybackRing id={asset.id} read={AssetPreview.getProgress} />}
      </button>
      <div className="library-title">
        <span>{title}</span>
        {asset.favorite === 1 && (
          <span className="badge library-flag" role="img" aria-label={t('library.row.favoriteBadge')} title={t('library.row.favoriteBadge')}>
            <PiStarFill aria-hidden="true" />
          </span>
        )}
        {hasSoundShaping(asset) && (
          <span className="badge library-flag" role="img" aria-label={t('library.row.tunedBadge')} title={t('library.row.tunedBadge')}>
            <PiSlidersHorizontalFill aria-hidden="true" />
          </span>
        )}
        {asset.keeper_notes !== '' && (
          <span className="badge library-flag" role="img" aria-label={t('library.row.notesBadge')} title={t('library.row.notesBadge')}>
            <PiNoteFill aria-hidden="true" />
          </span>
        )}
        {relation && <span className="badge">{t(`library.relation.${relation}`)}</span>}
        {isTrimmed(asset) && <span className="badge">{cutLabel(asset)}</span>}
        {isMissing && (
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
        {!isEffect(type) && tagList}
      </div>
      <div className="library-facts">
        <span className="badge">{typeLabel(type)}</span>
        <span className="library-duration numeric" title={t('library.row.duration')}>
          {duration_ms !== null && formatTime(duration_ms, { compact: true })}
        </span>
        {isEffect(type) ? tagList : <HarmonyCells asset={asset} onMatch={onMatch} />}
      </div>
      <VolumeSlider label={t('library.volumeOf', { title })} value={asset.volume} onChange={(volume) => onVolume(asset, volume)} />
      <button
        type="button"
        className="is-quiet is-icon library-row-favorite"
        data-control="favorite"
        aria-label={t('library.row.favorite', { title })}
        aria-pressed={asset.favorite === 1}
        onClick={() => onFavorite(asset)}
      >
        {asset.favorite === 1 ? <PiStarFill aria-hidden="true" /> : <PiStarBold aria-hidden="true" />}
      </button>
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
