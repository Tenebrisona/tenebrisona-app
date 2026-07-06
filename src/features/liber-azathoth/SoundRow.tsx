import { memo } from 'react'
import { PiPencilSimpleFill, PiTrashFill } from 'react-icons/pi'
import type { KeyRelation } from '../../shared/harmony'
import { isTrimmed } from '../../shared/trim'
import type { Asset } from '../../shared/types/investigation.types'
import MissingBadge from '../../shared/ui/missing-badge/missing-badge'
import VolumeSlider from '../../shared/ui/volume-slider/volume-slider'
import HarmonyCells from './HarmonyCells'
import { TYPE_LABELS, cutLabel, isEffect } from './sounds'

const RELATION_LABELS: Record<KeyRelation, string> = {
  same: 'Mesmo tom',
  relative: 'Tom relativo',
  fifth: 'A uma quinta'
}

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
  const { title, type, tags } = asset
  return (
    <li
      data-sound={asset.id}
      className={isFound ? 'is-found' : undefined}
      style={gap > 0 ? { marginTop: gap } : undefined}
      aria-posinset={position}
      aria-setsize={count}
    >
      <div className="library-title">
        <span>{title}</span>
        {relation && <span className="badge">{RELATION_LABELS[relation]}</span>}
        {isTrimmed(asset) && <span className="badge">{cutLabel(asset)}</span>}
        {asset.missing_flag === 1 && (
          <>
            <MissingBadge />
            <button
              type="button"
              className="relink-button"
              aria-label={`Localizar arquivo de ${title}`}
              disabled={isSearching}
              onClick={() => onRelink(asset.id)}
            >
              Localizar arquivo
            </button>
          </>
        )}
      </div>
      <div className="library-facts">
        <span className="badge">{TYPE_LABELS[type]}</span>
        {!isEffect(type) && <HarmonyCells asset={asset} onMatch={onMatch} />}
        {isEffect(type) && tags.length > 0 && (
          <ul className="library-wide-cell" aria-label="Tags">
            {tags.map((tag) => <li key={tag} className="badge library-tag">{tag}</li>)}
          </ul>
        )}
      </div>
      <VolumeSlider label={`Volume de ${title}`} value={asset.volume} onChange={(volume) => onVolume(asset, volume)} />
      <div className="library-row-actions">
        <button type="button" className="is-quiet" aria-label={`Editar ${title}`} title="Editar" onClick={() => onEdit(asset)}>
          <PiPencilSimpleFill aria-hidden="true" />
          <span>Editar</span>
        </button>
        <button
          type="button"
          className="is-quiet is-danger"
          aria-label={`Remover ${title}`}
          title="Remover"
          onClick={() => onRemove(asset)}
        >
          <PiTrashFill aria-hidden="true" />
          <span>Remover</span>
        </button>
      </div>
    </li>
  )
})
