import { AssetPlayer } from './AssetPlayer'
import { PlaylistPlayer } from './PlaylistPlayer'
import type { PlaylistSource } from './PlaylistPlayer'
import { activeLayers, activeStings, changeLayers, createStingScheduler } from '../state/continuous-scene'
import type { Asset, ContinuousScene } from '../shared/types/investigation.types'

/** When the session closes, whatever the time of the scene: at once, without a click. */
const LEAVE_FADE = 0.05

/** What the player needs to know that is not in the scene. */
export interface SceneLibrary {
  /** The sound as it is now. */
  find: (assetId: number) => Asset | undefined
  /** Undefined when the playlist is gone. */
  playlist: (playlistId: number) => PlaylistSource | undefined
  /** A sound that could not be played. The rest of the scene goes on. */
  onError: (asset: Asset, cause: unknown) => void
}

export interface ContinuousSceneState {
  scene: ContinuousScene | null
  /** The ambiences that this scene holds. */
  layerIds: readonly number[]
  hasStings: boolean
}

const SILENT: ContinuousSceneState = { scene: null, layerIds: [], hasStings: false }

/** The music that the scenes put on, to take away with them. */
type OwnMusic = { kind: 'playlist' | 'track'; id: number } | null

/**
 * ContinuousScenePlayer — holds the atmosphere of a place: its ambiences, its music
 * and a sting now and then. From one scene to the next only what is different changes.
 * It only plays: the level of the Mythos Meter belongs to the state of the game.
 */
class ContinuousScenePlayerClass {
  private static instance: ContinuousScenePlayerClass
  /** For the order of the stings, their waits and their jitter. A test can choose it. */
  random: () => number = Math.random
  private state: ContinuousSceneState = SILENT
  private listeners = new Set<() => void>()
  private library: SceneLibrary | null = null
  private music: OwnMusic = null
  /** Tracks of the scenes: the one before stays until the new one is heard. */
  private readonly tracks = new Set<number>()
  /** Aborted when the scene leaves, for the stings still loading. */
  private abort = new AbortController()
  /** The stings that fired since the session opened. A long one may still be heard. */
  private readonly struck = new Set<number>()
  private readonly stings = createStingScheduler({ random: () => this.random(), strike: (id) => this.strike(id) })

  private constructor() {
    // Every sound is already gone: only what would start others is left
    AssetPlayer.onStopAll(() => {
      this.struck.clear()
      this.clear()
    })
  }

  static getInstance(): ContinuousScenePlayerClass {
    if (!ContinuousScenePlayerClass.instance) {
      ContinuousScenePlayerClass.instance = new ContinuousScenePlayerClass()
    }
    return ContinuousScenePlayerClass.instance
  }

  subscribe = (listener: () => void): (() => void) => {
    this.listeners.add(listener)
    return () => this.listeners.delete(listener)
  }

  getState = (): ContinuousSceneState => this.state

  /** Goes from the scene that is on, if any, to this one. */
  play(scene: ContinuousScene, library: SceneLibrary): void {
    this.library = library
    this.abort.abort()
    this.abort = new AbortController()
    const seconds = scene.crossfade_ms / 1000
    const typeOf = (id: number) => library.find(id)?.type

    const layers = activeLayers(scene.ambience_layers, typeOf)
    const { leaving, staying, entering } = changeLayers(this.state.layerIds, layers)
    for (const id of leaving) AssetPlayer.stopLoop(id, seconds)
    // One that the Keeper stopped by hand starts again here
    for (const { asset_id, volume } of [...staying, ...entering]) this.loop(library.find(asset_id)!, volume, seconds)
    this.playMusic(scene, library, seconds)

    const stings = activeStings(scene.stings, typeOf)
    this.stings.start({ ids: stings.map(({ asset_id }) => asset_id), minSeconds: scene.sting_min_interval_s, maxSeconds: scene.sting_max_interval_s })
    void this.warm(stings.map(({ asset_id }) => asset_id), this.abort.signal)
    this.update({ scene, layerIds: layers.map(({ asset_id }) => asset_id), hasStings: stings.length > 0 })
  }

  /** Fades out what the scenes put on. The loops and the playlists that the Keeper started stay. */
  stop(seconds = (this.state.scene?.crossfade_ms ?? 0) / 1000): void {
    const { scene, layerIds } = this.state
    if (!scene) return
    for (const id of layerIds) AssetPlayer.stopLoop(id, seconds)
    this.stopMusic(seconds)
    this.clear()
  }

  /** The session closed. */
  leave(): void {
    this.struck.forEach((id) => AssetPlayer.stopEffect(id))
    this.struck.clear()
    this.stop(LEAVE_FADE)
    // Also what a scene before had stopped, in its long fade
    AssetPlayer.hurryStopped(LEAVE_FADE)
    this.hold(false)
  }

  /** Strikes one sting at once, drawn or chosen. Returns it, or null when nothing can strike now. */
  strikeNow(assetId?: number): number | null {
    return this.stings.strikeNow(assetId)
  }

  /** In the vacuum nothing strikes. */
  hold(isVacuum: boolean): void {
    this.stings.hold(isVacuum)
  }

  private loop(asset: Asset, gain: number, fade: number, onHeard = () => {}): void {
    AssetPlayer.startLoop(asset, { gain, fade }).then(onHeard, (cause: unknown) => this.library?.onError(asset, cause))
  }

  private playMusic({ music_mode, playlist_id, music_asset_id, music_volume }: ContinuousScene, library: SceneLibrary, seconds: number): void {
    if (music_mode === 'keep') return
    if (music_mode === 'silence') {
      PlaylistPlayer.stop(seconds)
      AssetPlayer.stopMusic(seconds)
      this.tracks.clear()
      this.music = null
      return
    }
    if (music_mode === 'track') {
      const asset = music_asset_id === null ? undefined : library.find(music_asset_id)
      if (asset?.type !== 'music') return
      // What plays stays until this one is heard, for the two to overlap
      const left = PlaylistPlayer.release()
      if (left !== null) this.tracks.add(left)
      const own: OwnMusic = { kind: 'track', id: asset.id }
      this.music = own
      this.tracks.add(asset.id)
      this.loop(asset, music_volume, seconds, () => {
        // Given up before it was heard, it took nothing away
        if (this.music !== own || !AssetPlayer.getPlayingIds().has(asset.id)) return
        // Also one still loading, which would come in over this one
        for (const id of this.tracks) if (id !== asset.id) AssetPlayer.stopLoop(id, seconds)
        this.tracks.clear()
        this.tracks.add(asset.id)
      })
      return
    }
    const source = playlist_id === null ? undefined : library.playlist(playlist_id)
    if (playlist_id === null || !source) return
    if (PlaylistPlayer.getState().playback?.playlistId === playlist_id) {
      PlaylistPlayer.setGain(music_volume, seconds)
    } else {
      const onStart = () => {
        AssetPlayer.stopMusic(seconds)
        this.tracks.clear()
      }
      PlaylistPlayer.play(source, { gain: music_volume, fade: seconds, onStart })
    }
    this.music = { kind: 'playlist', id: playlist_id }
  }

  /** Unless the Keeper has chosen another music since. */
  private stopMusic(seconds: number): void {
    this.tracks.forEach((id) => AssetPlayer.stopLoop(id, seconds))
    if (this.music?.kind === 'playlist' && PlaylistPlayer.getState().playback?.playlistId === this.music.id) PlaylistPlayer.stop(seconds)
  }

  private strike(assetId: number): void {
    const { scene } = this.state
    const asset = this.library?.find(assetId)
    const sting = scene?.stings.find(({ asset_id }) => asset_id === assetId)
    if (!asset || !sting) return
    this.struck.add(assetId)
    // The time makes it a shot of a scene, which always fires
    AssetPlayer.fire(asset, { at: 0, signal: this.abort.signal, random: this.random, gain: sting.volume })
      .catch((cause: unknown) => this.library?.onError(asset, cause))
  }

  /** One at a time, so that a strike does not wait for its file. */
  private async warm(ids: readonly number[], signal: AbortSignal): Promise<void> {
    for (const id of ids) {
      if (signal.aborted) return
      const asset = this.library?.find(id)
      if (asset) await AssetPlayer.warm(asset)
    }
  }

  private clear(): void {
    this.stings.stop()
    this.abort.abort()
    this.music = null
    this.tracks.clear()
    if (this.state.scene) this.update(SILENT)
  }

  private update(state: ContinuousSceneState): void {
    this.state = state
    this.listeners.forEach((listener) => listener())
  }
}

export const ContinuousScenePlayer = ContinuousScenePlayerClass.getInstance()
