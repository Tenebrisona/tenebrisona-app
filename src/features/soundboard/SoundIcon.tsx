import { PiLightningFill, PiMicrophoneFill, PiMusicNotesFill, PiWavesBold } from 'react-icons/pi'
import type { AssetType } from '../../shared/types/investigation.types'

const ICONS = { music: PiMusicNotesFill, ambience: PiWavesBold, sfx: PiLightningFill, voice: PiMicrophoneFill } as const

/** What kind of sound it is. Always beside a text that says it, or its name. */
export default function SoundIcon({ type }: { type: AssetType }) {
  const Icon = ICONS[type]
  return <Icon className="sound-icon" aria-hidden="true" />
}
