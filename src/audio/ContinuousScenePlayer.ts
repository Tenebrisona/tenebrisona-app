import { AssetPlayer } from './AssetPlayer'
import { PlaylistPlayer } from './PlaylistPlayer'
import type { PlaylistSource } from './PlaylistPlayer'
import { StemClock } from './StemClock'
import { activeLayers, activeStems, activeStings, changeLayers, createStingScheduler, levelFadeSeconds, mixScene, musicSourceOf, PREPARED_MIX, stemGain, stingWait } from '../state/continuous-scene'
import type { LiveMix, StingPool } from '../state/continuous-scene'
import { drawMotion } from '../shared/spatial'
import type { MythosLevel } from '../shared/types/audio.types'
import type { Asset, AssetType, ContinuousScene, SceneLayer } from '../shared/types/investigation.types'

/** When the session closes, whatever the time of the scene: at once, without a click. */
const LEAVE_FADE = 0.05
/** Of a layer that the Keeper turns on or off in the scene that plays. */
const TOGGLE_FADE = 1
/** Of a slider: it follows the finger. */
const SLIDER_RAMP = 0.05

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
  /** As it was saved. */
  scene: ContinuousScene | null
  /** What the Keeper changed in it since it started. */
  mix: LiveMix
  /** The ambiences of the scene that belong to the level. */
  layerIds: readonly number[]
  /** The layers of its music that are heard at the level. The others play in silence. */
  stemIds: readonly number[]
  /** Some sting may strike at the level. */
  hasStings: boolean
}

const SILENT: ContinuousSceneState = { scene: null, mix: PREPARED_MIX, layerIds: [], stemIds: [], hasStings: false }

interface StemMusic {
  kind: 'stems'
  /** The time that they share, for a layer that comes in later. */
  clock: StemClock
  stems: readonly SceneLayer[]
  volume: number
}

/** The music that the scenes put on, to take away with them. */
type OwnMusic = { kind: 'playlist' | 'track'; id: number } | StemMusic | null

/**
 * ContinuousScenePlayer — holds the atmosphere of a place: its ambiences, its music
 * and a sting now and then. From one scene to the next only what is different changes.
 * It only plays: the level of the Mythos Meter belongs to the state of the game, and moves the scene that is on.
 */
class ContinuousScenePlayerClass {
  private static instance: ContinuousScenePlayerClass
  /** For the order of the stings, their waits and their jitter. A test can choose it. */
  random: () => number = Math.random
  private state: ContinuousSceneState = SILENT
  private listeners = new Set<() => void>()
  private library: SceneLibrary | null = null
  private music: OwnMusic = null
  /** The scene that is on, with the mix of the Keeper. */
  private mixed: ContinuousScene | null = null
  private mix = PREPARED_MIX
  private level: MythosLevel = 1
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

  /** Goes from the scene that is on, if any, to this one, as it was saved, at the level where the game is or is about to be. */
  play(scene: ContinuousScene, library: SceneLibrary, level = this.level): void {
    this.library = library
    this.level = level
    this.mix = PREPARED_MIX
    this.mixed = scene
    this.abort.abort()
    this.abort = new AbortController()
    const seconds = scene.crossfade_ms / 1000

    const layers = activeLayers(scene.ambience_layers, this.typeOf, level)
    const { leaving, staying, entering } = changeLayers(this.state.layerIds, layers)
    for (const id of leaving) AssetPlayer.stopLoop(id, seconds)
    // One that the Keeper stopped by hand starts again here
    for (const { asset_id, volume } of [...staying, ...entering]) this.loop(library.find(asset_id)!, volume, seconds)
    this.playMusic(scene, library, seconds)

    this.stings.start(this.stingPool(scene))
    // Also the ones of the other levels, which may come at any moment
    void this.warm(activeStings(scene.stings, this.typeOf).map(({ asset_id }) => asset_id), this.abort.signal)
    this.update(this.describe(scene))
  }

  /** The state of the game changed. In the vacuum nothing strikes. */
  applySession({ level, isVacuum }: { level: MythosLevel; isVacuum: boolean }): void {
    this.setMythosLevel(level)
    this.hold(isVacuum)
  }

  /** What the scene has at the new level comes in, and the rest goes. What both have is not touched, and the music goes on from where it is. */
  setMythosLevel(level: MythosLevel): void {
    if (level === this.level) return
    this.level = level
    const { mixed, library } = this
    const { scene, layerIds } = this.state
    if (!scene || !mixed || !library) return
    const seconds = levelFadeSeconds(scene)
    const { leaving, entering } = changeLayers(layerIds, activeLayers(mixed.ambience_layers, this.typeOf, level))
    for (const id of leaving) AssetPlayer.stopLoop(id, seconds)
    for (const { asset_id, volume } of entering) this.loop(library.find(asset_id)!, volume, seconds)
    // Also when a scene that keeps the music came after the one that put it on
    if (this.music?.kind === 'stems') {
      const { clock, stems, volume } = this.music
      for (const stem of stems) if (AssetPlayer.clockOf(stem.asset_id) === clock) AssetPlayer.setLoopGain(stem.asset_id, stemGain(stem, level, volume), seconds)
    }
    this.stings.change(this.stingPool(mixed))
    this.update(this.describe(scene))
  }

  /** Changes how the scene that is on sounds, and not what was saved of it. The next scene starts without it. */
  remix(change: Partial<LiveMix>): void {
    const { scene, layerIds } = this.state
    const { mixed: before, library } = this
    if (!scene || !before || !library) return
    this.mix = { ...this.mix, ...change }
    const mixed = this.mixed = mixScene(scene, this.mix)
    const { leaving, staying, entering } = changeLayers(layerIds, activeLayers(mixed.ambience_layers, this.typeOf, this.level))
    for (const id of leaving) AssetPlayer.stopLoop(id, TOGGLE_FADE)
    // One that the Keeper stopped by hand stays so
    for (const { asset_id, volume } of staying) AssetPlayer.setLoopGain(asset_id, volume, SLIDER_RAMP)
    for (const { asset_id, volume } of entering) this.loop(library.find(asset_id)!, volume, TOGGLE_FADE)
    if (musicSourceOf(scene) === 'stems') this.remixStems(before, mixed, library)
    this.stings.pause(this.mix.areStingsPaused)
    if (change.intensity !== undefined) this.stings.change(this.stingPool(mixed))
    this.update(this.describe(scene))
  }

  /** What another music took away does not come back from here: it only comes back as it is now. */
  private remixStems(before: ContinuousScene, mixed: ContinuousScene, library: SceneLibrary): void {
    const old = new Map(activeStems(before.music_stems, this.typeOf).map((stem) => [stem.asset_id, stem]))
    const stems = activeStems(mixed.music_stems, this.typeOf)
    const isAdding = stems.some(({ asset_id }) => !old.has(asset_id))
    if (this.music?.kind !== 'stems' || (isAdding && this.hasStems())) {
      if (isAdding) this.playStems(mixed, library, TOGGLE_FADE)
      return
    }
    const { clock, volume } = this.music
    this.music.stems = stems
    for (const id of old.keys()) if (AssetPlayer.clockOf(id) === clock && !stems.some(({ asset_id }) => asset_id === id)) AssetPlayer.stopLoop(id, TOGGLE_FADE)
    for (const stem of stems) {
      if (AssetPlayer.clockOf(stem.asset_id) !== clock) continue
      const isToggled = (old.get(stem.asset_id)?.volume === 0) !== (stem.volume === 0)
      AssetPlayer.setLoopGain(stem.asset_id, stemGain(stem, this.level, volume), isToggled ? TOGGLE_FADE : SLIDER_RAMP)
    }
  }

  /** The layers that the scenes put on still play, heard or not. */
  hasStems(): boolean {
    return this.music?.kind === 'stems' && AssetPlayer.stemsOf(this.music.clock).length > 0
  }

  /** Puts on again, in step and at the level of now, the layers that another music took away. */
  resumeStems(seconds: number): void {
    if (this.music?.kind !== 'stems' || !this.library || this.hasStems()) return
    this.startStems({ ...this.music, clock: new StemClock() }, this.library, seconds, false)
  }

  /** The scene that is on takes the place of what the app plays at levels II and III. Without any file to play, it does not. */
  replacesMythosLayers(): boolean {
    const scene = this.mixed
    if (scene?.replaces_mythos_layers !== 1) return false
    return musicSourceOf(scene) !== 'stems' || activeStems(scene.music_stems, this.typeOf).some(({ asset_id }) => this.library?.find(asset_id)?.missing_flag !== 1)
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

  private typeOf = (id: number): AssetType | undefined => this.library?.find(id)?.type

  private stingPool(scene: ContinuousScene): StingPool {
    const ids = activeStings(scene.stings, this.typeOf, this.level).map(({ asset_id }) => asset_id)
    return { ids, ...stingWait(scene, this.level) }
  }

  /** What belongs to the level now. */
  private describe(scene: ContinuousScene): ContinuousSceneState {
    const { ambience_layers, music_stems, stings } = this.mixed ?? scene
    const idsOf = (active: typeof activeLayers, layers: ContinuousScene['ambience_layers']) => active(layers, this.typeOf, this.level).map(({ asset_id }) => asset_id)
    return {
      scene,
      mix: this.mix,
      layerIds: idsOf(activeLayers, ambience_layers),
      stemIds: musicSourceOf(scene) === 'stems' ? idsOf(activeStems, music_stems) : [],
      hasStings: idsOf(activeStings, stings).length > 0
    }
  }

  private loop(asset: Asset, gain: number, fade: number, onHeard = () => {}, stems?: StemClock, sync?: boolean): void {
    AssetPlayer.startLoop(asset, { gain, fade, stems, sync }).then(onHeard, (cause: unknown) => this.library?.onError(asset, cause))
  }

  /** All of them start, on the same sample. The level only tells which ones are heard. */
  private playStems(scene: ContinuousScene, library: SceneLibrary, seconds: number): void {
    const stems = activeStems(scene.music_stems, this.typeOf)
    const wanted = new Set(stems.map(({ asset_id }) => asset_id))
    AssetPlayer.dropLoadingStems(wanted, seconds)
    if (stems.length === 0) {
      // As with a track that is gone: the music of the Keeper stays. The layers of another scene do not
      AssetPlayer.stopStems(seconds)
      return
    }
    // With a layer in common it is the same music, which goes on
    const clock = stems.map(({ asset_id }) => AssetPlayer.clockOf(asset_id)).find((one) => one !== null) ?? new StemClock()
    for (const id of AssetPlayer.stemsOf(clock)) if (!wanted.has(id)) AssetPlayer.stopLoop(id, seconds)
    this.startStems({ clock, stems, volume: scene.music_volume }, library, seconds)
  }

  private startStems({ clock, stems, volume }: Pick<StemMusic, 'clock' | 'stems' | 'volume'>, library: SceneLibrary, seconds: number, sync?: boolean): void {
    const wanted = new Set(stems.map(({ asset_id }) => asset_id))
    // What plays stays until the layers are heard, for the two to overlap
    const left = PlaylistPlayer.release()
    if (left !== null) this.tracks.add(left)
    const own: OwnMusic = { kind: 'stems', clock, stems, volume }
    this.music = own
    const onHeard = (id: number) => {
      // Given up before it was heard, it took nothing away
      if (this.music !== own || AssetPlayer.clockOf(id) !== clock) return
      // Also a track still loading, which would come in over this music
      for (const id of this.tracks) if (!wanted.has(id)) AssetPlayer.stopLoop(id, seconds)
      this.tracks.clear()
    }
    for (const stem of stems) {
      const asset = library.find(stem.asset_id)
      if (asset) this.loop(asset, stemGain(stem, this.level, volume), seconds, () => onHeard(stem.asset_id), clock, sync)
    }
  }

  private playMusic(scene: ContinuousScene, library: SceneLibrary, seconds: number): void {
    const { playlist_id, music_asset_id, music_volume } = scene
    const music_mode = musicSourceOf(scene)
    if (music_mode === 'stems') return this.playStems(scene, library, seconds)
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
      AssetPlayer.dropLoadingStems(new Set([asset.id]), seconds)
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
    // Only scenes have them, and one that never came in may have left the ones before
    AssetPlayer.stopStems(seconds)
    if (this.music?.kind === 'playlist' && PlaylistPlayer.getState().playback?.playlistId === this.music.id) PlaylistPlayer.stop(seconds)
  }

  private strike(assetId: number): void {
    const scene = this.mixed
    const asset = this.library?.find(assetId)
    const sting = scene?.stings.find(({ asset_id }) => asset_id === assetId)
    if (!asset || !sting) return
    this.struck.add(assetId)
    // One with a way of its own keeps it
    const motion = scene?.spatial_stings === 1 && asset.spatial_path === 'off' ? drawMotion(this.random) : undefined
    // The time makes it a shot of a scene, which always fires
    AssetPlayer.fire(asset, { at: 0, signal: this.abort.signal, random: this.random, gain: sting.volume, motion })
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
    this.mixed = null
    this.mix = PREPARED_MIX
    this.tracks.clear()
    if (this.state.scene) this.update(SILENT)
  }

  private update(state: ContinuousSceneState): void {
    this.state = state
    this.listeners.forEach((listener) => listener())
  }
}

export const ContinuousScenePlayer = ContinuousScenePlayerClass.getInstance()
