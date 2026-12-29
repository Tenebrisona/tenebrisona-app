import { appFile } from './app-file'
import { AudioEngine } from './AudioEngine'
import { ClipCache } from './ClipCache'
import { clipBuffer } from './clip'
import { levelsOf } from './clip-levels'
import { assertEffectLength, EffectTooLongError } from './effect-limit'
import { slotOf } from './native-sound-slots'
import { NATIVE_SYNTHS } from './native-synths'
import type { SoundSlotId } from './native-synths'
import { resolveLoop } from './loop-range'
import { rampTo } from './ramp'
import { highestLift } from './asset-chain'
import type { Draw } from './asset-chain'
import { playShapedClip } from './shaped-clip'
import { earsReady } from './spatial-dsp'
import type { PacedHandle, SoundHandle } from './sounds'
import { assetUrl, nativeRecordingUrl } from '../shared/local-audio'
import { CHASE_RECORDING_IDS, CHASE_RECORDINGS, chaseRecording, NATIVE_RECORDINGS, slotOfRecording } from '../shared/native-recordings'
import type { RecordingId } from '../shared/native-recordings'
import { defaultNativeSound, NATIVE_SOUND_IDS, NATIVE_SOUND_RULES } from '../shared/native-sounds'
import type { NativeSoundConfig, NativeSoundId } from '../shared/native-sounds'
import { CHASE_STYLES } from '../shared/types/chase.types'
import type { ChaseStyle } from '../shared/types/chase.types'
import { isTrimmed } from '../shared/trim'
import type { Asset } from '../shared/types/investigation.types'

/** About 2.5 minutes of stereo for the sounds that play once. The loops may be long, and have the usual limit of the cache. */
const SHORT_CACHE_BYTES = 64 * 1024 * 1024
/** Past this, a file is only read when its sound starts. */
const PRELOAD_BYTES = 128 * 1024 * 1024
/** From the old sound to the new one, when the Keeper changes a slot that is playing. */
const SWITCH_SECONDS = 0.3
/** A drag sends many values: the synthesizer starts again once, after the last. */
const SETTLE_MS = 150
/** The end of a loop is blended into this much of what comes before its start. */
const SEAM_SECONDS = 0.01
/** They are only read when a sound goes away or is about to start. */
const NEVER_RESTART = ['echo_seconds', 'silence_seconds']

/** How fast a file of a chase plays when they are far apart, and when they are within reach. */
const FAR_SPEED = 0.94
const NEAR_SPEED = 1.1
const speedAt = (pace: number) => FAR_SPEED + (NEAR_SPEED - FAR_SPEED) * Math.min(1, Math.max(0, pace))

/** Why a slot plays its synthesizer although it has a file. */
export type FileProblem = 'missing' | 'too_long' | 'unreadable'
/** A slot, or a file of a psychological pool by the id of its stinger. */
export type ProblemKey = NativeSoundId | `stinger:${number}`

export interface SlotClip {
  clip: AudioBuffer
  /** Seconds of the clip where a loop goes back to, after its introduction. */
  loopStart: number
  /** What the volume of the slot becomes for this file. */
  gain: number
}

export interface NativeSoundOptions {
  /** How long the sound is needed, for the synthesizers that have an end. */
  seconds?: number
  /** Called once, when a sound that does not repeat reaches its end. */
  onEnded?: () => void
  /** What the jitter of a file drew, for a phone to hear the same. Left out, it draws. */
  draw?: Draw
  /** For the Keeper to hear a slot that is turned off. */
  evenIfOff?: boolean
  /** For the sounds of a chase: where it is, and how close they are, from 0 to 1. */
  chase?: { style: ChaseStyle; pace: number }
}

interface Slot {
  config: NativeSoundConfig
  asset: Asset | null
}

/** Changes when the slot must read another file, or another part of it. */
export const fileKey = ({ id, file_path, start_ms, end_ms, intro_end_ms }: Asset) => `${id}|${start_ms}-${intro_end_ms}-${end_ms}|${file_path}`

/** What is done to the file while it plays. A change is heard as another sound in the place of this one. */
const soundKey = (asset: Asset) =>
  [asset.fade_in_ms, asset.fade_out_ms, asset.pitch_semitones, asset.filter_type, asset.filter_hz, asset.pan, asset.room_mix, asset.vintage, asset.pitch_jitter_cents, asset.volume_jitter_db, asset.pan_jitter,
    asset.spatial_path, asset.spatial_depth, asset.spatial_speed].join()

/** A loop is cut in another way and has more memory, so what happens to a file depends on it. */
const clipKey = (isLoop: boolean, asset: Asset) => `${isLoop}|${fileKey(asset)}`

const RECORDING_IDS: readonly RecordingId[] = [...NATIVE_SOUND_IDS, ...CHASE_RECORDING_IDS]
const recordingOf = (id: RecordingId): Asset => appFile(-1 - RECORDING_IDS.indexOf(id), {
  title: id, type: NATIVE_SOUND_RULES[slotOfRecording(id)].isLoop ? 'ambience' : 'sfx', volume: { ...NATIVE_RECORDINGS, ...CHASE_RECORDINGS }[id]?.volume ?? 1
})
const isRecording = ({ id }: Asset) => id < 0
/** Null for a file of the Keeper. */
const recordingIn = (asset: Asset): RecordingId | null => (isRecording(asset) ? RECORDING_IDS[-1 - asset.id] : null)

/** Of the clips that have an introduction. */
const loopStarts = new WeakMap<AudioBuffer, number>()

function cut(file: AudioBuffer, asset: Asset, isLoop: boolean): AudioBuffer {
  if (!isLoop && !isTrimmed(asset)) return file
  const { start, end, repeat } = resolveLoop(asset, file.duration, isLoop)
  if (repeat > start) {
    const clip = clipBuffer(AudioEngine.ctx, file, { start, end, repeat }, 'loop')
    // In whole samples, as the clip was cut
    loopStarts.set(clip, (Math.round(repeat * file.sampleRate) - Math.round(start * file.sampleRate)) / file.sampleRate)
    return clip
  }
  // A loop needs something before its start to lead into it, or any file would click when it repeats
  const first = isLoop && end - start > SEAM_SECONDS * 4 ? Math.max(start, SEAM_SECONDS) : start
  return clipBuffer(AudioEngine.ctx, file, { start: first, end }, isLoop ? 'loop' : 'oneshot')
}

/**
 * NativeSounds — the sounds of the app, each one by its recording, by its synthesizer
 * when this copy of the app has no recording of it, or by a file of the Keeper. The session modules say when a sound starts and stops; what it is made
 * of comes from the configuration, and a change is heard at once in what is playing.
 *
 * Without a configuration, every slot is the sound of the app at the default volume.
 */
class NativeSoundsClass {
  private static instance: NativeSoundsClass
  private readonly slots = new Map<NativeSoundId, Slot>(
    NATIVE_SOUND_IDS.map((id) => [id, { config: defaultNativeSound(id), asset: null }])
  )
  /** The ones that came with this copy of the app. */
  private recordings: ReadonlyMap<RecordingId, Asset> = new Map()
  private readonly clips = { loop: new ClipCache(), once: new ClipCache(SHORT_CACHE_BYTES) }
  private readonly loading = new Map<string, Promise<AudioBuffer>>()
  /** By `clipKey`, so that another file has another chance. */
  private readonly failed = new Map<string, FileProblem>()
  private readonly playing = new Set<NativeSound>()
  private readonly changeListeners = new Set<(id: NativeSoundId) => void>()
  private readonly problemListeners = new Set<() => void>()
  private problems: ReadonlyMap<ProblemKey, FileProblem> = new Map()
  private stingerProblems: ReadonlyMap<number, FileProblem> = new Map()
  private preloading: AbortController | null = null

  private constructor() {}

  static getInstance(): NativeSoundsClass {
    if (!NativeSoundsClass.instance) {
      NativeSoundsClass.instance = new NativeSoundsClass()
    }
    return NativeSoundsClass.instance
  }

  /** Takes the configuration in use and the library where its files are. */
  configure(configs: readonly NativeSoundConfig[], assets: readonly Asset[]): void {
    const byId = new Map(assets.map((asset) => [asset.id, asset]))
    const changed: NativeSoundId[] = []
    for (const config of configs) {
      const asset = config.custom_asset_id === null ? null : (byId.get(config.custom_asset_id) ?? null)
      const old = this.slots.get(config.slot_id)!
      if (old.config === config && old.asset === asset) continue
      if (old.asset && asset?.id === old.asset.id) {
        if (asset.file_path !== old.asset.file_path) for (const cache of Object.values(this.clips)) cache.delete(asset.id)
        if (asset.missing_flag !== old.asset.missing_flag) for (const isLoop of [true, false]) this.failed.delete(clipKey(isLoop, asset))
      }
      this.slots.set(config.slot_id, { config, asset })
      changed.push(config.slot_id)
    }
    if (changed.length > 0) this.announce(changed)
    void this.preload()
  }

  /** The recordings that came with this copy of the app. */
  setRecordings(ids: readonly RecordingId[]): void {
    this.recordings = new Map(ids.map((id) => [id, recordingOf(id)]))
    this.announce([...new Set(ids.map(slotOfRecording))])
    void this.preload()
  }

  param(id: NativeSoundId, name: string): number {
    return this.slots.get(id)!.config.dsp_params[name]
  }

  config(id: NativeSoundId): NativeSoundConfig {
    return this.slots.get(id)!.config
  }

  /**
   * What the slot plays: the file of the Keeper or, without one that can be used, the recording
   * of the app, which in a chase depends on the terrain. Null when it uses the synthesizer.
   */
  fileOf(id: NativeSoundId, style?: ChaseStyle): Asset | null {
    const { config, asset } = this.slots.get(id)!
    if (config.mode === 'custom' && asset && !this.problemOf(id)) return asset
    // Without its file, a terrain has its own synthesizer, which is closer than the recording of another one
    const recording = this.recordings.get(chaseRecording(id, style) ?? id)
    return recording && !this.failed.has(clipKey(NATIVE_SOUND_RULES[id].isLoop, recording)) ? recording : null
  }

  /** Whether `fileOf` is the recording of the app, and not a file of the Keeper. */
  playsRecording(id: NativeSoundId): boolean {
    const file = this.fileOf(id)
    return file !== null && isRecording(file)
  }

  /** The decoded file of the slot, or null while it is read. */
  clipOf(id: NativeSoundId, style?: ChaseStyle): SlotClip | null {
    const asset = this.fileOf(id, style)
    if (!asset) return null
    const clip = this.cacheOf(id).get(asset.id, asset)
    if (!clip) {
      void this.load(id, asset).catch(() => {})
      return null
    }
    return this.ready(id, asset, clip)
  }

  /** Starts the sound of a slot. It follows the configuration until it is stopped or ends. */
  start(id: SoundSlotId, destination: AudioNode, options: NativeSoundOptions = {}): PacedHandle {
    const sound = new NativeSound(id, destination, options, () => this.playing.delete(sound))
    this.playing.add(sound)
    sound.refresh()
    return sound
  }

  /** Reads the file of a slot again after a problem. */
  retry(id: NativeSoundId): void {
    const { asset } = this.slots.get(id)!
    if (asset && this.failed.delete(clipKey(NATIVE_SOUND_RULES[id].isLoop, asset))) this.announce([id])
  }

  /** Of the slots and of the psychological pools. */
  getProblems = (): ReadonlyMap<ProblemKey, FileProblem> => this.problems

  /** From StingerPools, by the id of the stinger: the screens warn about every file in one place. */
  setStingerProblems(problems: ReadonlyMap<number, FileProblem>): void {
    this.stingerProblems = problems
    this.announce([])
  }

  subscribeProblems = (listener: () => void): (() => void) => {
    this.problemListeners.add(listener)
    return () => this.problemListeners.delete(listener)
  }

  /** For what follows the configuration without being a sound of its own. */
  onChange(listener: (id: NativeSoundId) => void): () => void {
    this.changeListeners.add(listener)
    return () => this.changeListeners.delete(listener)
  }

  /** The volume that the file has in the library, held down in the slots that must stay quiet or level with others. */
  private gainOf(id: NativeSoundId, asset: Asset, clip: AudioBuffer): number {
    const limits = slotOf(id)
    if (limits.peak === null && limits.rms === null) return asset.volume
    const { peak, rms } = levelsOf(clip)
    const room = Math.min((limits.peak ?? Infinity) / Math.max(peak, 1e-6), (limits.rms ?? Infinity) / Math.max(rms, 1e-6))
    return Math.min(1, asset.volume) * Math.min(1, room / highestLift(NATIVE_SOUND_RULES[id].isLoop ? { ...asset, pan_jitter: 0 } : asset))
  }

  private ready(id: NativeSoundId, asset: Asset, clip: AudioBuffer): SlotClip {
    return { clip, loopStart: loopStarts.get(clip) ?? 0, gain: this.gainOf(id, asset, clip) }
  }

  private cacheOf(id: NativeSoundId): ClipCache {
    return NATIVE_SOUND_RULES[id].isLoop ? this.clips.loop : this.clips.once
  }

  private problemOf(id: NativeSoundId): FileProblem | null {
    const { config, asset } = this.slots.get(id)!
    if (config.mode !== 'custom' || !asset) return null
    return asset.missing_flag === 1 ? 'missing' : (this.failed.get(clipKey(NATIVE_SOUND_RULES[id].isLoop, asset)) ?? null)
  }

  private announce(ids: readonly NativeSoundId[]): void {
    const ofSlots = NATIVE_SOUND_IDS.flatMap((id) => {
      const problem = this.problemOf(id)
      return problem ? [[id, problem] as const] : []
    })
    const ofStingers = [...this.stingerProblems].map(([id, problem]) => [`stinger:${id}` as const, problem] as const)
    this.problems = new Map<ProblemKey, FileProblem>([...ofSlots, ...ofStingers])
    for (const sound of [...this.playing]) if (ids.includes(sound.id)) sound.refresh()
    for (const id of ids) this.changeListeners.forEach((listener) => listener(id))
    this.problemListeners.forEach((listener) => listener())
  }

  /** Two slots with the same file, or two starts in a row, read it once. */
  private load(id: NativeSoundId, asset: Asset): Promise<AudioBuffer> {
    const { isLoop } = NATIVE_SOUND_RULES[id]
    const file = fileKey(asset)
    const key = clipKey(isLoop, asset)
    const loading = this.loading.get(key) ?? this.read(asset, isLoop).then(
      (clip) => {
        // The asset may point to another file by now, and the cache only knows its id
        if (!isRecording(asset) && ![...this.slots.values()].some((slot) => slot.asset && fileKey(slot.asset) === file)) return clip
        const cache = this.cacheOf(id)
        cache.set(asset.id, asset, clip)
        // Measured now, and not when a scene starts it
        this.gainOf(id, asset, clip)
        // It would be read again at every start
        if (!cache.get(asset.id, asset)) throw new EffectTooLongError()
        return clip
      }
    ).catch(
      (error: unknown) => {
        console.warn(`[NativeSounds] ${recordingIn(asset) ?? `asset ${asset.id}`} cannot be used`, error)
        this.failed.set(key, error instanceof EffectTooLongError ? 'too_long' : 'unreadable')
        const recording = recordingIn(asset)
        this.announce(NATIVE_SOUND_IDS.filter((other) => (recording && slotOfRecording(recording) === other) || this.slots.get(other)!.asset?.id === asset.id))
        throw error
      }
    ).finally(() => this.loading.delete(key))
    this.loading.set(key, loading)
    return loading
  }

  private async read(asset: Asset, isLoop: boolean): Promise<AudioBuffer> {
    const recording = recordingIn(asset)
    if (recording !== null) return cut(await AudioEngine.decode(nativeRecordingUrl(recording), recording), asset, isLoop)
    await assertEffectLength(assetUrl(asset.id))
    return cut(await AudioEngine.decodeAsset(asset.id), asset, isLoop)
  }

  /** Reads the files ahead, one at a time, so that a scene does not wait for them. It also finds the ones with a problem. */
  private async preload(): Promise<void> {
    this.preloading?.abort()
    const { signal } = (this.preloading = new AbortController())
    if (NATIVE_SOUND_IDS.some((id) => this.config(id).enabled && (this.fileOf(id)?.spatial_path ?? 'off') !== 'off')) void earsReady()
    // The terrains last: only a chase needs them
    const terrains = CHASE_STYLES.flatMap((style) => NATIVE_SOUND_IDS.flatMap((id) => (chaseRecording(id, style) ? [{ id, style }] : [])))
    for (const { id, style } of [...NATIVE_SOUND_IDS.map((id) => ({ id, style: undefined })), ...terrains]) {
      if (signal.aborted) return
      const asset = this.config(id).enabled ? this.fileOf(id, style) : null
      const cache = this.cacheOf(id)
      if (!asset || cache.bytes > PRELOAD_BYTES || cache.get(asset.id, asset)) continue
      await this.load(id, asset).catch(() => {})
    }
  }

  /** For NativeSound: calls back when the file is in the cache. Failures come by `refresh`. */
  whenLoaded(id: NativeSoundId, asset: Asset, action: (ready: SlotClip) => void): void {
    this.load(id, asset).then((clip) => {
      // Its volume may have changed while it was being read
      const current = isRecording(asset) ? asset : this.fileOf(id)
      action(this.ready(id, current?.id === asset.id ? current : asset, clip))
    }, () => {})
  }
}

/** One synthesizer or one file, with its volume. */
interface Run {
  handle: SoundHandle & Partial<PacedHandle>
  level: GainNode
  /** What the volume of the slot is multiplied by. */
  gain: number
}

/** A sound that is on, whatever it is made of now. */
class NativeSound implements PacedHandle {
  readonly id: SoundSlotId
  private readonly destination: AudioNode
  private readonly options: NativeSoundOptions
  private readonly onOver: () => void
  private readonly startedAt = AudioEngine.currentTime
  private run: Run | null = null
  /** What `run` is, or is about to be. */
  private key = 'off'
  /** Null in a sound that has no chase. */
  private pace: number | null
  private settling: ReturnType<typeof setTimeout> | undefined
  /** Changes when a file that is being read is no longer wanted. */
  private turn = 0

  constructor(id: SoundSlotId, destination: AudioNode, options: NativeSoundOptions, onOver: () => void) {
    this.id = id
    this.destination = destination
    this.options = options
    this.onOver = onOver
    this.pace = options.chase?.pace ?? null
  }

  /** Follows the configuration: only the volume, or another sound in the place of this one. */
  refresh(): void {
    clearTimeout(this.settling)
    const config = NativeSounds.config(this.id)
    const isOn = config.enabled || this.options.evenIfOff === true
    const asset = NativeSounds.fileOf(this.id, this.options.chase?.style)
    const params = Object.entries(config.dsp_params).filter(([name]) => !NEVER_RESTART.includes(name))
    const key = !isOn ? 'off' : asset ? `file ${fileKey(asset)} ${soundKey(asset)}` : `synthetic ${JSON.stringify(params)}`
    if (key === this.key) {
      this.applyVolume()
      return
    }
    const change = () => {
      this.key = key
      this.turn++
      if (!isOn) this.retire(SWITCH_SECONDS)
      else if (asset) this.playFile(asset)
      else this.playSynth()
    }
    if (key.startsWith('synthetic') && this.key.startsWith('synthetic')) {
      this.applyVolume()
      this.settling = setTimeout(change, SETTLE_MS)
    } else {
      change()
    }
  }

  stop(fadeSeconds = 0.4): void {
    clearTimeout(this.settling)
    this.turn++
    this.retire(fadeSeconds)
    this.onOver()
  }

  /** Without a chase, it changes nothing. */
  setPace(pace: number, seconds = 0): void {
    if (this.pace === null) return
    this.pace = pace
    this.run?.handle.setPace?.(pace, seconds)
  }

  private playSynth(): void {
    this.replace(1, (to, onEnded) => NATIVE_SYNTHS[this.id](AudioEngine.ctx, to, {
      param: (name) => NativeSounds.param(this.id, name),
      seconds: this.options.seconds ?? 10,
      elapsed: AudioEngine.currentTime - this.startedAt,
      ...(this.options.chase && { chase: { style: this.options.chase.style, pace: this.pace! } }),
      onEnded
    }))
  }

  /** Until the file is ready, the sound that was playing goes on. */
  private playFile(asset: Asset, ready = NativeSounds.clipOf(this.id, this.options.chase?.style)): void {
    if (ready) {
      const { isLoop } = NATIVE_SOUND_RULES[this.id]
      this.replace(ready.gain, (to, onEnded) => {
        const clip = playShapedClip(to, { clip: ready.clip, loopStart: ready.loopStart, sound: asset, loop: isLoop, draw: this.options.draw, onEnded })
        const setPace = (pace: number, seconds = 0) => clip.setSpeed(speedAt(pace), seconds)
        // Only what repeats follows the chase
        if (!isLoop || this.pace === null) return clip
        setPace(this.pace)
        return { stop: clip.stop, setPace }
      })
      return
    }
    const { turn } = this
    NativeSounds.whenLoaded(this.id, asset, (loaded) => {
      if (turn === this.turn) this.playFile(asset, loaded)
    })
  }

  private replace(gain: number, start: (to: AudioNode, onEnded: () => void) => Run['handle']): void {
    this.retire(SWITCH_SECONDS)
    const level = new GainNode(AudioEngine.ctx, { gain: this.volumeAt(AudioEngine.currentTime) * gain })
    level.connect(this.destination)
    const run: Run = {
      level,
      gain,
      handle: start(level, () => {
        level.disconnect()
        if (this.run !== run) return
        this.run = null
        // A change that was about to be heard would start it again
        clearTimeout(this.settling)
        this.turn++
        this.onOver()
        this.options.onEnded?.()
      })
    }
    this.run = run
    this.scheduleRise(AudioEngine.currentTime)
  }

  private retire(fadeSeconds: number): void {
    if (!this.run) return
    const { handle, level } = this.run
    this.run = null
    handle.stop(fadeSeconds)
    // Late on purpose: the clock of the sound falls behind on a busy computer
    setTimeout(() => level.disconnect(), fadeSeconds * 1000 + 500)
  }

  private applyVolume(): void {
    if (!this.run) return
    const { level, gain } = this.run
    // From the file, whose own volume may have changed too
    if (this.key.startsWith('file')) this.run.gain = NativeSounds.clipOf(this.id, this.options.chase?.style)?.gain ?? gain
    const at = AudioEngine.currentTime + 0.05
    rampTo(level.gain, this.volumeAt(at) * this.run.gain, 0.05)
    this.scheduleRise(at)
  }

  /** The volume of the slot. The tension of a pushed roll grows into it. */
  private volumeAt(time: number): number {
    const { volume, dsp_params: { start_volume, rise_seconds } } = NativeSounds.config(this.id)
    const full = Math.min(volume, slotOf(this.id).maxVolume)
    if (start_volume === undefined) return full
    return full * (start_volume + (1 - start_volume) * Math.min(1, (time - this.startedAt) / rise_seconds))
  }

  private scheduleRise(from: number): void {
    const { start_volume, rise_seconds } = NativeSounds.config(this.id).dsp_params
    const end = this.startedAt + rise_seconds
    if (!this.run || start_volume === undefined || end <= from) return
    const { gain } = this.run.level
    gain.setValueAtTime(this.volumeAt(from) * this.run.gain, from)
    gain.linearRampToValueAtTime(this.volumeAt(end) * this.run.gain, end)
  }
}

export const NativeSounds = NativeSoundsClass.getInstance()
