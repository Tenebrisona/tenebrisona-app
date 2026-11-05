import { PiPlayFill } from 'react-icons/pi'
import { usePlaylistState } from './playlist-playback'
import { useAtmosphere, useScenePlayer } from './scene-player'
import { t } from '../../shared/i18n'
import { useLocale } from '../../shared/i18n/use-locale'

export type DeckId = 'scenes' | 'playlists' | 'loops'

type DeckTabsProps = {
  /** The ones that have something for Ao Vivo. */
  shown: readonly DeckId[]
  open: DeckId
  playingLoops: number
  onOpen: (deck: DeckId) => void
}

/** DeckTabs — which deck is in sight when only one fits. Each marks that it has something on, even while it is hidden. */
export default function DeckTabs({ shown, open, playingLoops, onOpen }: DeckTabsProps) {
  useLocale()
  const running = useScenePlayer((s) => s.running)
  const atmosphere = useAtmosphere().scene
  const { playback } = usePlaylistState()
  const decks: { id: DeckId; label: string; on: string | null }[] = [
    { id: 'scenes', label: t('sounds.scenes'), on: running ? t('sounds.progress', { step: running.run.next + 1, total: running.run.steps.length }) : atmosphere && '1' },
    { id: 'playlists', label: t('sounds.playlists'), on: playback && '1' },
    { id: 'loops', label: t('sounds.loops'), on: playingLoops > 0 ? String(playingLoops) : null }
  ]

  return (
    <div className="deck-tabs segments" role="group" aria-label={t('sounds.deckTabs')}>
      {decks.filter(({ id }) => shown.includes(id)).map(({ id, label, on }) => (
        <button key={id} type="button" aria-pressed={open === id} aria-label={on ? t('sounds.deckOn', { deck: label, on }) : label} onClick={() => onOpen(id)}>
          {label}
          {on && <PiPlayFill className="deck-on" aria-hidden="true" />}
        </button>
      ))}
    </div>
  )
}
