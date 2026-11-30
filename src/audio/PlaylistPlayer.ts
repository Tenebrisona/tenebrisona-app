import { AssetPlayer } from './AssetPlayer'
import type { LoopMix } from './AssetPlayer'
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

/** PlaylistPlayer — plays the tracks of one playlist in order. The end of each track starts the next one. */
class PlaylistPlayerClass {
  private static instance: PlaylistPlayerClass
  private state: PlaylistState = { playback: null, skipped: null }
  private listeners = new Set<() => void>()
  private source: PlaylistSource | null = null
  private playlist: PlayablePlaylist | null = null
  /** Each track has its own number: whatever an older one reports is ignored. */
  private run = 0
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
  play(source: PlaylistSource, { gain = 1, fade, itemId }: LoopMix & { itemId?: number } = {}): void {
    this.stop(fade)
    this.gain = gain
    this.source = source
    this.playlist = null
    this.failuresInARow = 0
    this.start(Math.max(0, source.read()?.tracks.findIndex((track) => track.itemId === itemId) ?? 0), fade)
  }

  /** For the track that plays and the next ones. */
  setGain(gain: number, seconds?: number): void {
    this.gain = gain
    const { playback } = this.state
    if (playback) AssetPlayer.setLoopGain(playback.asset.id, gain, seconds)
  }

  stop(seconds?: number): void {
    const playing = this.state.playback
    this.run++
    this.update({ playback: null, skipped: null })
    if (playing) AssetPlayer.stopLoop(playing.asset.id, seconds)
  }

  next(): void {
    const playing = this.state.playback
    if (!playing) return
    this.run++
    AssetPlayer.stopLoop(playing.asset.id)
    this.failuresInARow = 0
    this.advance(playing)
  }

  private start(index: number, fade?: number): void {
    this.playlist = this.source?.read() ?? this.playlist
    const track = this.playlist?.tracks[index]
    if (!this.playlist || !track) return this.update({ ...this.state, playback: null })

    const { id, name } = this.playlist
    const { itemId, asset } = track
    const playback: PlaylistPlayback = { playlistId: id, name, itemId, index, asset }
    const run = ++this.run
    const askedAt = new Date()
    this.update({ ...this.state, playback })

    const fail = (cause?: unknown) => {
      console.error(`[PlaylistPlayer] could not play asset ${asset.id}`, cause)
      this.failuresInARow++
      this.update({ ...this.state, skipped: asset.title })
      this.advance(playback)
    }

    AssetPlayer.playTrack(asset, (end) => {
      if (run !== this.run) return
      if (end === 'failed') return fail()
      // Someone stopped the sound itself, or another music took its place
      if (end === 'stopped') return this.update({ ...this.state, playback: null })
      this.failuresInARow = 0
      this.advance(playback)
    }, { gain: this.gain, fade }).then(
      (hasStarted) => {
        if (hasStarted && run === this.run && this.playlist) this.source?.onTrack(asset, this.playlist, askedAt)
      },
      (cause: unknown) => {
        if (run === this.run) fail(cause)
      }
    )
  }

  private advance(from: PlaylistPlayback): void {
    this.playlist = this.source?.read() ?? this.playlist
    const { tracks, mode } = this.playlist ?? { tracks: [], mode: 'oneshot' as const }
    const index = nextIndex(tracks.map(({ itemId }) => itemId), from, mode)
    // A playlist without a single good file would go around forever
    if (index === null || this.failuresInARow >= tracks.length) return this.update({ ...this.state, playback: null })
    this.start(index)
  }

  private update(state: PlaylistState): void {
    this.state = state
    this.listeners.forEach((listener) => listener())
  }
}

export const PlaylistPlayer = PlaylistPlayerClass.getInstance()
