import { AssetPlayer } from './AssetPlayer'
import type { LoopMix, TrackEnd } from './AssetPlayer'
import { nextIndex } from './playlist-order'
import type { Asset, PlaylistMode } from '../shared/types/investigation.types'

export interface PlaylistTrack {
  itemId: number
  asset: Asset
}

export interface PlayablePlaylist {
  id: number
  name: string
  mode: PlaylistMode
  /** How long the tracks overlap. */
  crossfadeMs: number
  tracks: PlaylistTrack[]
}

export interface PlaylistPlayback {
  playlistId: number
  name: string
  itemId: number
  /** Index of the track that plays now. */
  index: number
  asset: Asset
}

export interface PlaylistState {
  playback: PlaylistPlayback | null
  /** Title of the last track that could not be played and was skipped. */
  skipped: string | null
}

export interface PlaylistSource {
  /** The playlist as it is now, so that edits count from the next track on. Undefined keeps the last one. */
  read: () => PlayablePlaylist | undefined
  /** Called once the track is heard. `askedAt` is from before it loaded. */
  onTrack: (asset: Asset, playlist: PlayablePlaylist, askedAt: Date) => void
}

/** One turn of a track. The same sound has another one each time that it comes. */
interface Turn {
  playback: PlaylistPlayback
  isHeard: boolean
  /** It opens before the one that is heard is over, which is still the one to show. */
  isAhead: boolean
  /** The only track of the playlist, which repeats without being opened again. */
  isEndless: boolean
}

interface StartOptions extends LoopMix {
  isAhead?: boolean
}

export interface PlaylistMix extends LoopMix {
  /** The track to start from. */
  itemId?: number
  /** Called when the first track is heard, or when none can be. */
  onStart?: () => void
}

const isBed = ({ type }: Asset) => type === 'music' || type === 'ambience'

/**
 * PlaylistPlayer — plays the tracks of one playlist in order. Two musics overlap: the next one opens before the
 * end of the one that is heard, which only leaves when the new one comes in.
 */
class PlaylistPlayerClass {
  private static instance: PlaylistPlayerClass
  private state: PlaylistState = { playback: null, skipped: null }
  private listeners = new Set<() => void>()
  private source: PlaylistSource | null = null
  private playlist: PlayablePlaylist | null = null
  /** The last track asked for. Whatever another one reports, except `leaving`, is ignored. */
  private current: Turn | null = null
  /** Still heard, until `current` is. */
  private leaving: Turn | null = null
  private onStart: (() => void) | null = null
  private failuresInARow = 0
  /** From the scene that plays it, over the volume of each track. */
  private gain = 1

  private constructor() {}

  static getInstance(): PlaylistPlayerClass {
    if (!PlaylistPlayerClass.instance) {
      PlaylistPlayerClass.instance = new PlaylistPlayerClass()
    }
    return PlaylistPlayerClass.instance
  }

  subscribe = (listener: () => void): (() => void) => {
    this.listeners.add(listener)
    return () => this.listeners.delete(listener)
  }

  getState = (): PlaylistState => this.state

  getGain = (): number => this.gain

  /** Starts a playlist in place of the one that is playing. Without `itemId`, or if it is gone, from the first track. */
  play(source: PlaylistSource, { gain = 1, fade, sync, itemId, onStart }: PlaylistMix = {}): void {
    this.leaveCurrent()
    this.gain = gain
    this.source = source
    this.playlist = null
    this.onStart = onStart ?? null
    this.failuresInARow = 0
    this.update({ playback: null, skipped: null })
    this.start(Math.max(0, source.read()?.tracks.findIndex((track) => track.itemId === itemId) ?? 0), { fade, sync })
  }

  /** For the track that plays and the next ones. */
  setGain(gain: number, seconds?: number): void {
    this.gain = gain
    for (const turn of [this.leaving, this.current]) if (turn) AssetPlayer.setLoopGain(turn.playback.asset.id, gain, seconds)
  }

  /** At once or, for a scene, in `seconds`. */
  stop(seconds?: number): void {
    // The one that waits goes first: without it, the other would come back
    const turns = [this.current, this.leaving]
    this.forget()
    for (const turn of turns) if (turn) stopTurn(turn, seconds)
  }

  /** Lets go of the playlist, and of the track that is heard, for another music to replace it. Returns its sound. */
  release(): number | null {
    this.leaveCurrent()
    const { leaving } = this
    this.forget()
    return leaving?.playback.asset.id ?? null
  }

  next(): void {
    const { current } = this
    if (!current) return
    this.failuresInARow = 0
    // The one on the way is already the next
    if (current.isAhead && !current.isHeard) return this.start(current.playback.index)
    this.leaveCurrent()
    this.advance(current.playback)
  }

  /** Call when the playlists change: a track that repeats alone learns that it has company. */
  refresh(): void {
    const { current } = this
    if (!current?.isEndless || !current.isHeard) return
    const playlist = this.source?.read()
    if (playlist && isAlone(playlist) && playlist.tracks[0].itemId === current.playback.itemId) return
    if (AssetPlayer.finishPass(current.playback.asset.id)) current.isEndless = false
  }

  private start(index: number, { fade, sync, isAhead = false }: StartOptions = {}): void {
    this.playlist = this.source?.read() ?? this.playlist
    const track = this.playlist?.tracks[index]
    if (!this.playlist || !track) return this.finish(fade)

    const { id, name, crossfadeMs } = this.playlist
    const { itemId, asset } = track
    const playback: PlaylistPlayback = { playlistId: id, name, itemId, index, asset }
    const turn: Turn = { playback, isHeard: false, isAhead, isEndless: isAlone(this.playlist) && isBed(asset) }
    const askedAt = new Date()
    this.current = turn
    if (!isAhead) this.update({ ...this.state, playback })
    const after = this.leaving?.playback.asset.id
    // The same sound twice: its player takes the first one away
    if (after === asset.id) this.leaving = null

    const hear = () => {
      if (turn !== this.current || turn.isHeard) return
      turn.isHeard = true
      // The one before made it to its end
      if (isAhead && this.leaving) this.failuresInARow = 0
      this.leaving = null
      if (isAhead) this.update({ ...this.state, playback })
      // After its player has let go of the one before
      queueMicrotask(() => {
        if (turn !== this.current) return
        this.tellStart()
        if (this.playlist) this.source?.onTrack(asset, this.playlist, askedAt)
      })
    }
    AssetPlayer.playTrack(asset, (end) => this.onEnd(turn, end), {
      gain: this.gain, fade, sync, after, crossfadeMs, isAtEnd: isAhead, isEndless: turn.isEndless,
      onHeard: hear, onApproachingEnd: () => this.overlap(turn)
    }).then(
      (hasStarted) => {
        if (hasStarted) hear()
      },
      (cause: unknown) => {
        if (turn === this.current) this.fail(turn, cause)
      }
    )
  }

  /** Only what holds a mood overlaps: a line or an effect is heard to its end. */
  private overlap(turn: Turn): void {
    if (turn !== this.current || !isBed(turn.playback.asset)) return
    const index = this.indexAfter(turn.playback)
    const next = index === null ? undefined : this.playlist?.tracks[index]
    if (index === null || !next || !isBed(next.asset)) return
    this.leaving = turn
    this.start(index, { isAhead: true })
  }

  private onEnd(turn: Turn, end: TrackEnd): void {
    if (turn === this.leaving) {
      this.leaving = null
      const { current } = this
      if (!current?.isAhead) return
      // Someone stopped the one that is shown
      if (end === 'stopped') this.stop()
      // It was over before the next one could open
      else this.update({ ...this.state, playback: current.playback })
      return
    }
    if (turn !== this.current) return
    if (end === 'failed') return this.fail(turn)
    // Someone stopped the sound itself, or another music took its place
    if (end === 'stopped') return this.finish()
    this.failuresInARow = 0
    this.advance(turn.playback)
  }

  private fail({ playback, isAhead }: Turn, cause?: unknown): void {
    console.error(`[PlaylistPlayer] could not play asset ${playback.asset.id}`, cause)
    this.failuresInARow++
    this.update({ ...this.state, skipped: playback.asset.title })
    this.advance(playback, isAhead && this.leaving !== null)
  }

  private indexAfter(from: PlaylistPlayback): number | null {
    this.playlist = this.source?.read() ?? this.playlist
    const { tracks, mode } = this.playlist ?? { tracks: [], mode: 'oneshot' as const }
    // A playlist without a single good file would go around forever
    if (this.failuresInARow >= tracks.length) return null
    return nextIndex(tracks.map(({ itemId }) => itemId), from, mode)
  }

  private advance(from: PlaylistPlayback, isAhead = false): void {
    const index = this.indexAfter(from)
    const next = index === null ? undefined : this.playlist?.tracks[index]
    if (index !== null && !(isAhead && next && !isBed(next.asset))) return this.start(index, { isAhead })
    if (!isAhead) return this.finish()
    // Nothing can come over the one that is heard, which goes on to its end
    this.current = this.leaving
    this.leaving = null
  }

  /** The track that is heard stays until the next one is. One that was still on the way is given up. */
  private leaveCurrent(): void {
    const { current } = this
    this.current = null
    if (current?.isHeard) this.leaving = current
    else if (current) stopTurn(current)
  }

  /** There is nothing else to play. */
  private finish(seconds?: number): void {
    const { leaving } = this
    this.tellStart()
    const { skipped } = this.state
    this.forget()
    if (skipped !== null) this.update({ playback: null, skipped })
    if (leaving) AssetPlayer.stopLoop(leaving.playback.asset.id, seconds)
  }

  private forget(): void {
    this.current = this.leaving = this.onStart = null
    this.update({ playback: null, skipped: null })
  }

  private tellStart(): void {
    const { onStart } = this
    this.onStart = null
    onStart?.()
  }

  private update(state: PlaylistState): void {
    this.state = state
    this.listeners.forEach((listener) => listener())
  }
}

const isAlone = ({ mode, tracks }: PlayablePlaylist) => mode === 'loop' && tracks.length === 1

function stopTurn({ playback }: Turn, seconds?: number): void {
  if (seconds === undefined) AssetPlayer.cutLoop(playback.asset.id)
  else AssetPlayer.stopLoop(playback.asset.id, seconds)
}

export const PlaylistPlayer = PlaylistPlayerClass.getInstance()
