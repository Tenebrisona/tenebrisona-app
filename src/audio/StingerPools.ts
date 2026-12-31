import { appFile } from './app-file'
import { AudioEngine } from './AudioEngine'
import { ClipCache } from './ClipCache'
import { clipBuffer } from './clip'
import { assertEffectLength, EffectTooLongError } from './effect-limit'
import { APP_STINGER_IDS, APP_STINGER_VOLUME, APP_STINGERS } from '../shared/app-stingers'
import type { AppStinger, AppStingerId } from '../shared/app-stingers'
import { drawShot, moved } from '../shared/asset-shape'
import type { Draw } from '../shared/asset-shape'
import { DEFAULT_ASSET_SOUND } from '../shared/asset-sound'
import type { AssetSound } from '../shared/asset-sound'
import { fileKey, NativeSounds } from './NativeSounds'
import type { FileProblem, ProblemKey } from './NativeSounds'
import { earsReady } from './spatial-dsp'
import { appStingerUrl, assetUrl } from '../shared/local-audio'
import { MAX_NATIVE_VOLUME } from '../shared/native-sounds'
import type { NativeSoundId } from '../shared/native-sounds'
import { BOUT_SLOT_MOMENTS, boutMotion, defaultBoutEffect, MAX_STING_SECONDS, playsAt, POOL_SLOTS, STINGER_POOL_IDS } from '../shared/psychological'
import type { BoutEffect, BoutMoment, BoutTrack, PsychologicalConfig, Stinger, StingerPoolId } from '../shared/psychological'
import { NO_MOTION } from '../shared/spatial'
import type { SpatialMotion } from '../shared/spatial'
import { resolveTrim } from '../shared/trim'
import { BOUT_KINDS } from '../shared/types/sanity.types'
import type { BoutKind } from '../shared/types/sanity.types'
import type { Asset } from '../shared/types/investigation.types'

/** About 4 minutes of 48 kHz stereo. */
const CACHE_BYTES = 96 * 1024 * 1024
/** Past this, a file is only read when its pool is about to need it. */
const PRELOAD_BYTES = 80 * 1024 * 1024
/** Among the stings of the app, the turn of the native slot. */
const SLOT_TURN = 0

/** The sting and its file have the same id, which is never the one of a file of the library. */
const appStingerId = (id: AppStingerId) => -1 - APP_STINGER_IDS.indexOf(id)
const momentOf = (id: AppStingerId) => (APP_STINGERS[id] as AppStinger).moment ?? 'any'

export interface DrawnStinger {
  id: number
  clip: AudioBuffer
  /** What its jitter drew. The table and a phone hear the same. */
  draw: Draw
}

/** A music of a bout that is on, and its file. */
export interface PlayableTrack {
  track: BoutTrack
  asset: Asset
}

/** StingerPools — the files that the Keeper gave to each bout and to each loss, the ones of the app, and what a bout does to the music. */
class StingerPoolsClass {
  private static instance: StingerPoolsClass
  /** Every draw of the bouts and of the losses comes from here, so that a test can choose them. */
  random: () => number = Math.random
  private config: PsychologicalConfig = { bouts: BOUT_KINDS.map(defaultBoutEffect), stingers: [], music: [] }
  private assets: ReadonlyMap<number, Asset> = new Map()
  private library: readonly Asset[] = []
  /** The stings that came with this copy of the app, and their files. */
  private appStingers: readonly Stinger[] = []
  private appFiles: ReadonlyMap<number, Asset> = new Map()
  private problems: ReadonlyMap<number, FileProblem> = new Map()
  private readonly clips = new ClipCache(CACHE_BYTES)
  private readonly loading = new Map<string, Promise<AudioBuffer>>()
  /** By `fileKey`, so that another file has another chance. */
  private readonly failed = new Map<string, FileProblem>()
  /** What each pool still has to play in each moment before it is shuffled again, next first. */
  private readonly bags = new Map<string, number[]>()
  private readonly lastDrawn = new Map<StingerPoolId, number>()
  private preloading: AbortController | null = null
  private readonly changeListeners = new Set<() => void>()
  private readonly problemListeners = new Set<() => void>()

  private constructor() {}

  static getInstance(): StingerPoolsClass {
    if (!StingerPoolsClass.instance) {
      StingerPoolsClass.instance = new StingerPoolsClass()
    }
    return StingerPoolsClass.instance
  }

  /** Takes the configuration in use and the library where its files are. */
  configure(config: PsychologicalConfig, assets: readonly Asset[]): void {
    this.config = config
    if (assets !== this.library) {
      const old = this.assets
      this.library = assets
      this.assets = new Map(assets.map((asset) => [asset.id, asset]))
      for (const asset of assets) {
        const before = old.get(asset.id)
        if (before && before.file_path !== asset.file_path) this.clips.delete(asset.id)
        if (before && before.missing_flag !== asset.missing_flag) this.failed.delete(fileKey(asset))
      }
    }
    this.findProblems()
    this.changeListeners.forEach((listener) => listener())
    void this.preload()
  }

  setAppStingers(ids: readonly AppStingerId[]): void {
    this.appFiles = new Map(ids.map((id) => [appStingerId(id), appFile(appStingerId(id), { title: id, type: 'sfx', volume: APP_STINGER_VOLUME[APP_STINGERS[id].pool_id] })]))
    this.appStingers = ids.map((id) => ({ id: appStingerId(id), pool_id: APP_STINGERS[id].pool_id, asset_id: appStingerId(id), enabled: true, volume: 1, moment: momentOf(id) }))
    void this.preload()
  }

  effectOf(kind: BoutKind): BoutEffect {
    return this.config.bouts.find((bout) => bout.kind === kind) ?? defaultBoutEffect(kind)
  }

  /** The musics of a bout that are on and whose file is there. */
  tracksOf(kind: BoutKind): PlayableTrack[] {
    return this.config.music.flatMap((track) => {
      const asset = this.assets.get(track.asset_id)
      return track.kind === kind && track.enabled && asset?.missing_flag === 0 ? [{ track, asset }] : []
    })
  }

  /** The volume of the stinger over the one that its file has in the library. A sting of the app follows the volume of its slot. */
  volumeOf(id: number): number {
    const stinger = this.stingerOf(id)
    const asset = this.fileOf(id)
    if (!stinger || !asset) return 0
    const volume = asset.id < 0 ? NativeSounds.config(POOL_SLOTS[stinger.pool_id]).volume : stinger.volume
    return Math.min(MAX_NATIVE_VOLUME, volume * asset.volume)
  }

  /** The file of the stinger in the library. Undefined for a sting of the app. */
  assetOf(id: number): Asset | undefined {
    const stinger = this.stingerOf(id)
    return stinger && this.assets.get(stinger.asset_id)
  }

  /** Which sting of the app it is. Undefined for a file of the library. */
  appStingerOf(id: number): AppStingerId | undefined {
    return APP_STINGER_IDS[-1 - id]
  }

  /** How the blows of a pool move around the head. The ones of a loss stay where they are. */
  motionOf(poolId: StingerPoolId): SpatialMotion {
    const kind = BOUT_KINDS.find((bout) => bout === poolId)
    return kind ? boutMotion(kind, this.effectOf(kind).spatial_path) : NO_MOTION
  }

  /** What is done to the file of the stinger while it plays. Its own way around the head wins over the one of its pool. */
  soundOf(id: number): AssetSound {
    const stinger = this.stingerOf(id)
    return moved<AssetSound>(this.fileOf(id) ?? DEFAULT_ASSET_SOUND, stinger && this.motionOf(stinger.pool_id))
  }

  /** The name of the file behind a problem of `NativeSounds.getProblems`. */
  titleOf(key: Exclude<ProblemKey, NativeSoundId>): string {
    const stinger = this.stingerOf(Number(key.slice(key.indexOf(':') + 1)))
    return (stinger && this.assets.get(stinger.asset_id)?.title) ?? ''
  }

  /**
   * The next file of a pool: shuffled, each one once, and never the same twice in a
   * row. Null when there is none ready, so that nobody waits for a file: the ones still
   * to be read are asked for, and keep their turn. With a moment, only the files that may play in it.
   */
  draw(poolId: StingerPoolId, now?: BoutMoment): DrawnStinger | null {
    const usable = this.config.stingers.filter(({ id, pool_id, enabled, moment }) => pool_id === poolId && enabled && playsAt(moment, now) && !this.problems.has(id))
    const drawn = this.drawFrom(poolId, usable.map(({ id }) => id), now)
    return drawn === 'slot' ? null : drawn
  }

  /**
   * The next sting of the app for a pool, or 'slot' when the native slot plays: in its turn, when the
   * Keeper gave it a file, and when this copy of the app has no sting for the pool. Null when nothing that
   * fits the moment is ready: after a fall, silence is better than another fall. An opening is never missing.
   */
  drawOfApp(poolId: StingerPoolId, now?: BoutMoment): DrawnStinger | 'slot' | null {
    const slot = POOL_SLOTS[poolId]
    if (NativeSounds.fileOf(slot) !== null && !NativeSounds.playsRecording(slot)) return 'slot'
    const stingers = this.appStingersOf(poolId)
    if (stingers.length === 0) return 'slot'
    const usable = stingers.filter(({ moment }) => playsAt(moment, now)).map(({ id }) => id)
    const kind = BOUT_KINDS.find((bout) => bout === poolId)
    const hasSlot = !kind || playsAt(BOUT_SLOT_MOMENTS[kind], now)
    return this.drawFrom(poolId, hasSlot ? [...usable, SLOT_TURN] : usable, now) ?? (now === 'after' ? null : 'slot')
  }

  private drawFrom(poolId: StingerPoolId, usable: readonly number[], now?: BoutMoment): DrawnStinger | 'slot' | null {
    const key = `${poolId} ${now ?? ''}`
    const isUsable = (id: number) => usable.includes(id)
    let bag = (this.bags.get(key) ?? []).filter(isUsable)
    if (bag.length === 0) bag = this.shuffle([...usable], this.lastDrawn.get(poolId))
    const isReady = (id: number) => id === SLOT_TURN || this.clipOf(id) !== null
    let drawn = bag.find(isReady)
    if (drawn === undefined) {
      // The rest of the bag is still being read: one that was already heard is better than none, unless it was the last
      drawn = usable.find((id) => id !== this.lastDrawn.get(poolId) && isReady(id))
    }
    bag = bag.filter((id) => id !== drawn)
    this.bags.set(key, bag)
    const [next] = bag
    if (next !== undefined && !isReady(next)) void this.load(next).catch(() => {})
    if (drawn === undefined) return null
    this.lastDrawn.set(poolId, drawn)
    return drawn === SLOT_TURN ? 'slot' : { id: drawn, clip: this.clipOf(drawn)!, draw: drawShot(this.random) }
  }

  /** Reads one file, whether or not it is turned on. A file that failed has another chance. */
  async open(id: number): Promise<DrawnStinger> {
    this.retry(id)
    return { id, clip: this.clipOf(id) ?? (await this.load(id)), draw: drawShot(this.random) }
  }

  /** Forgets that a file failed. It is read again when it is needed. */
  retry(id: number): void {
    const stinger = this.stingerOf(id)
    const asset = stinger && this.assets.get(stinger.asset_id)
    if (asset && this.failed.delete(fileKey(asset))) this.findProblems()
  }

  /** By the id of the stinger. */
  getProblems = (): ReadonlyMap<number, FileProblem> => this.problems

  subscribeProblems = (listener: () => void): (() => void) => {
    this.problemListeners.add(listener)
    return () => this.problemListeners.delete(listener)
  }

  /** For what is being heard to follow the configuration. */
  onChange(listener: () => void): () => void {
    this.changeListeners.add(listener)
    return () => this.changeListeners.delete(listener)
  }

  private stingerOf(id: number): Stinger | undefined {
    return (id < 0 ? this.appStingers : this.config.stingers).find((stinger) => stinger.id === id)
  }

  /** Without the ones that cannot be read. */
  private appStingersOf(poolId: StingerPoolId): Stinger[] {
    return this.appStingers.filter(({ id, pool_id }) => pool_id === poolId && !this.failed.has(fileKey(this.appFiles.get(id)!)))
  }

  /** In the library, or of the app. */
  private fileOf(id: number): Asset | undefined {
    const stinger = this.stingerOf(id)
    return stinger && (this.appFiles.get(stinger.asset_id) ?? this.assets.get(stinger.asset_id))
  }

  private clipOf(id: number): AudioBuffer | null {
    const asset = this.fileOf(id)
    return asset ? this.clips.get(asset.id, asset) : null
  }

  private shuffle(ids: number[], last: number | undefined): number[] {
    for (let i = ids.length - 1; i > 0; i--) {
      const j = Math.min(i, Math.floor(this.random() * (i + 1)))
      ;[ids[i], ids[j]] = [ids[j], ids[i]]
    }
    if (ids.length > 1 && ids[0] === last) ids.push(ids.shift()!)
    return ids
  }

  private findProblems(): void {
    const found = this.config.stingers.flatMap(({ id, asset_id }) => {
      const asset = this.assets.get(asset_id)
      const problem = asset && (asset.missing_flag === 1 ? 'missing' : this.failed.get(fileKey(asset)))
      return problem ? [[id, problem] as const] : []
    })
    // The screens compare the map, and this runs at every step of a drag
    if (found.length === this.problems.size && found.every(([id, problem]) => this.problems.get(id) === problem)) return
    this.problems = new Map(found)
    NativeSounds.setStingerProblems(this.problems)
    this.problemListeners.forEach((listener) => listener())
  }

  /** The same file in two pools is read once. */
  private load(id: number): Promise<AudioBuffer> {
    const asset = this.fileOf(id)
    if (!asset || asset.missing_flag === 1) return Promise.reject(new Error(`The file of stinger ${id} is missing`))
    const key = fileKey(asset)
    const loading = this.loading.get(key) ?? this.read(asset).then(
      (clip) => {
        // The asset may point to another file by now, and the cache only knows its id
        const current = this.appFiles.get(asset.id) ?? this.assets.get(asset.id)
        if (current && fileKey(current) === key) this.clips.set(asset.id, asset, clip)
        return clip
      },
      (error: unknown) => {
        console.warn(`[StingerPools] asset ${asset.id} cannot be used`, error)
        this.failed.set(key, error instanceof EffectTooLongError ? 'too_long' : 'unreadable')
        this.findProblems()
        throw error
      }
    ).finally(() => this.loading.delete(key))
    this.loading.set(key, loading)
    return loading
  }

  private async read(asset: Asset): Promise<AudioBuffer> {
    if (asset.id < 0) {
      const id = APP_STINGER_IDS[-1 - asset.id]
      return AudioEngine.decode(appStingerUrl(id), id)
    }
    await assertEffectLength(assetUrl(asset.id))
    const file = await AudioEngine.decodeAsset(asset.id)
    const { start, end } = resolveTrim(asset, file.duration)
    if (start === 0 && end === file.duration && end <= MAX_STING_SECONDS) return file
    return clipBuffer(AudioEngine.ctx, file, { start, end: Math.min(end, start + MAX_STING_SECONDS) }, 'oneshot')
  }

  /** Reads the files ahead, one at a time and one of each pool in turn. It also finds the ones with a problem. */
  private async preload(): Promise<void> {
    this.preloading?.abort()
    const { signal } = (this.preloading = new AbortController())
    // A blow does not wait for them
    if (BOUT_KINDS.some((kind) => this.motionOf(kind).spatial_path !== 'off')) void earsReady()
    const pools = STINGER_POOL_IDS.map((poolId) => {
      const chosen = this.config.stingers.filter(({ pool_id, enabled }) => pool_id === poolId && enabled)
      return chosen.length > 0 ? chosen : this.appStingersOf(poolId)
    })
    const longest = Math.max(...pools.map(({ length }) => length))
    for (let turn = 0; turn < longest; turn++) {
      for (const pool of pools) {
        const id = pool[turn]?.id
        if (id === undefined || this.problems.has(id) || this.clipOf(id)) continue
        if (this.clips.bytes > PRELOAD_BYTES) return
        await this.load(id).catch(() => {})
        if (signal.aborted) return
      }
    }
  }
}

export const StingerPools = StingerPoolsClass.getInstance()
