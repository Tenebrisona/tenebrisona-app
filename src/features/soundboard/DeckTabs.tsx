import { PiPlayFill } from 'react-icons/pi'
import { usePlaylistState } from './playlist-playback'
import { useScenePlayer } from './scene-player'

export type DeckId = 'scenes' | 'playlists' | 'loops'

type DeckTabsProps = {
  open: DeckId
  playingLoops: number
  onOpen: (deck: DeckId) => void
}

/** DeckTabs — which deck is in sight when only one fits. Each says what it has on, even while it is hidden. */
export default function DeckTabs({ open, playingLoops, onOpen }: DeckTabsProps) {
  const running = useScenePlayer((s) => s.running)
  const { playback } = usePlaylistState()
  const decks: { id: DeckId; label: string; on: string | null }[] = [
    { id: 'scenes', label: 'Cenas', on: running && `${running.run.next + 1} de ${running.run.steps.length}` },
    { id: 'playlists', label: 'Playlists', on: playback && '1' },
    { id: 'loops', label: 'Loops', on: playingLoops > 0 ? String(playingLoops) : null }
  ]

  return (
    <div className="deck-tabs segments" role="group" aria-label="Painel à vista">
      {decks.map(({ id, label, on }) => (
        <button key={id} type="button" aria-pressed={open === id} aria-label={on ? `${label}, ligado: ${on}` : label} onClick={() => onOpen(id)}>
          {label}
          {on && <span className="deck-on numeric"><PiPlayFill aria-hidden="true" />{on}</span>}
        </button>
      ))}
    </div>
  )
}
