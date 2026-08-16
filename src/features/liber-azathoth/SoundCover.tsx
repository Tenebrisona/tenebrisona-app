import { useState } from 'react'
import type { ComponentType } from 'react'
import { PiLightningFill, PiMicrophoneFill, PiMusicNotesFill, PiWavesBold } from 'react-icons/pi'
import { coverUrl } from '../../shared/local-audio'
import type { Asset, AssetType } from '../../shared/types/investigation.types'

const ICONS: Record<AssetType, ComponentType> = {
  music: PiMusicNotesFill,
  ambience: PiWavesBold,
  sfx: PiLightningFill,
  voice: PiMicrophoneFill
}

type SoundCoverProps = { asset: Pick<Asset, 'id' | 'type' | 'cover_file'> }

/** The image of a sound, or the icon of its type. Only decoration: the title is beside it. */
export default function SoundCover({ asset: { id, type, cover_file } }: SoundCoverProps) {
  /** The image that could not be drawn. Another one gets its own chance. */
  const [broken, setBroken] = useState<string | null>(null)
  const Icon = ICONS[type]
  return (
    <span className="sound-cover" aria-hidden="true">
      {cover_file !== null && cover_file !== broken
        ? <img src={coverUrl(id, cover_file)} alt="" loading="lazy" decoding="async" draggable={false} onError={() => setBroken(cover_file)} />
        : <Icon />}
    </span>
  )
}
