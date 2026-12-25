import { useState } from 'react'
import { coverUrl } from '../../shared/local-audio'
import type { ButtonCover } from './button-cover'
import './cover-backdrop.css'

/**
 * CoverBackdrop — the cover of a sound under the text of its button. Without one, or
 * when it cannot be drawn, there is nothing in the page and the button stays plain.
 * It goes last in the button, whose styles look at the first child.
 */
export default function CoverBackdrop({ cover }: { cover: ButtonCover | null }) {
  /** The image that could not be drawn. Another one gets its own chance. */
  const [broken, setBroken] = useState<string | null>(null)
  if (cover === null || cover.file === broken) return null
  const { assetId, file } = cover
  return (
    <span className="cover-backdrop" aria-hidden="true">
      <img src={coverUrl(assetId, file)} alt="" loading="lazy" decoding="async" draggable={false} onError={() => setBroken(file)} />
    </span>
  )
}
