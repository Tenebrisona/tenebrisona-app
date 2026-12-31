import { AssetPlayer } from './AssetPlayer'
import { roomTail, speedOf } from './asset-chain'
import { AudioEngine } from './AudioEngine'
import { BoutMix } from './BoutMix'
import { BoutMusic } from './BoutMusic'
import type { SoundHandle } from './sounds'
import { CUT_SECONDS, drawSting, motionOf, playDrawnSting } from './sting'
import type { DrawnSting } from './sting'
import { StingerPools } from './StingerPools'
import type { DrawnStinger } from './StingerPools'
import { listenerOf, onWhisperLost, routingOf, sendWhisper, stopWhisper, useWhisperStore } from '../state/whisper.store'
import { boutWait, MAX_STING_SECONDS } from '../shared/psychological'
import type { BoutMoment } from '../shared/psychological'
import type { BoutKind } from '../shared/types/sanity.types'
import type { WhisperCue } from '../shared/types/whisper.types'

/** The blow that opens a bout, when it is the sound of the app. Most of those sounds have no end of their own. */
const OPENING_SECONDS = 8
/** The same for the stings that follow. */
const BURST_SECONDS = 6
/** For the whole table, however many bouts there are. */
const MAX_SOUNDING = 2
const MIN_GAP_SECONDS = 3
/** Until a sting that had no room tries again. */
const RETRY_SECONDS = 1

const ATTACK_SECONDS = 0.08
const RETURN_SECONDS = 3

interface Playing {
  kind: BoutKind
  /** Time of the context. Its rhythm changes from here. */
  startedAt: number
  /** The wait in use, to notice when the Keeper changes it. */
  wait: string
  timer?: ReturnType<typeof setTimeout>
  /** Time of the context when its next sting should have started, while there is no room for it. */
  dueAt?: number
}

/** A sting in the phone of its investigator, from the request until its end. */
interface Whisper {
  investigatorId: number
  sting: DrawnSting
  seconds: number
  /** The table does not hear it, so it takes over if the phone fails. */
  isPrivate: boolean
  /** Null until the phone confirms. */
  cueId: string | null
  /** Lost before its confirmation was read here. */
  lostCueId?: string
  timer?: ReturnType<typeof setTimeout>
}

/** The main process only sends short sounds: for any other file, the phone makes its own burst. */
function cueOf(sting: DrawnSting, bout: BoutKind, seconds: number): WhisperCue {
  const { file, draw } = sting
  const { spatial_path, spatial_depth, spatial_speed } = motionOf(sting)
  const way = spatial_path === 'off' ? {} : { motion: { spatial_path, spatial_depth, spatial_speed } }
  const burst: WhisperCue = { kind: 'bout', bout, seconds, ...(way.motion && { ...way, draw }) }
  if (!file) return burst
  const playback = { volume: StingerPools.volumeOf(file.id), draw, ...way }
  const stingerId = StingerPools.appStingerOf(file.id)
  if (stingerId) return { kind: 'app_stinger', stingerId, seconds, ...playback }
  const asset = StingerPools.assetOf(file.id)
  return asset && ['sfx', 'voice'].includes(asset.type) ? { kind: 'asset', assetId: asset.id, ...playback } : burst
}

/** How long the file is heard, with its speed and its echo. */
function lengthOf({ id, clip, draw }: DrawnStinger): number {
  const sound = StingerPools.soundOf(id)
  return Math.min(MAX_STING_SECONDS, clip.duration / speedOf(sound, draw) + roomTail(sound))
}

const waitKey = (kind: BoutKind) => {
  const { min_interval_s, max_interval_s, rhythm, first_wait_s } = StingerPools.effectOf(kind)
  return `${min_interval_s}-${max_interval_s} ${rhythm} ${first_wait_s}`
}

/**
 * BoutSounds — Surtos de Loucura. For as long as a bout lasts, it deforms the
 * soundtrack: it opens with a blow, and then strikes now and then, in a rhythm of its own, with a
 * file of its pool or with the sounds of the app. With a music of its own, `BoutMusic` plays it in the place of the
 * soundtrack. What only opens a bout, as a fall, is not heard again in it.
 *
 * "Parar tudo" silences the bouts of that moment for good: they give the soundtrack
 * back, and only a new bout is heard. The vacuum holds the stings, and leaves the
 * deformation for when the sound returns. The pause of the session only stops its clock.
 *
 * With a phone connected, or a player at the virtual tabletop, the stings of an investigator may go
 * to it, alone or also to the table. A private one that the phone does not play, or stops playing, is heard at the table
 * at once. The deformation of the soundtrack is always at the table.
 */
class BoutSoundsClass {
  private static instance: BoutSoundsClass
  /** By investigator, oldest first. */
  private readonly playing = new Map<number, Playing>()
  /** The stings heard now, oldest first. */
  private sounding: { investigatorId: number; sound: SoundHandle }[] = []
  /** The stings in the phones, by investigator. One that leaves this map is over, even if its answer is still to come. */
  private readonly whispers = new Map<number, Whisper>()
  /** Time of the context. */
  private lastStingAt = -Infinity
  private isHeld = false

  private constructor() {
    AssetPlayer.onStopAll(() => this.endAll(CUT_SECONDS, 0.5))
    StingerPools.onChange(() => {
      for (const [id, bout] of this.playing) if (bout.wait !== waitKey(bout.kind)) this.schedule(id, bout)
    })
    onWhisperLost(({ investigatorId, cueId }) => {
      const whisper = this.whispers.get(investigatorId)
      if (whisper?.cueId === null) whisper.lostCueId = cueId
      else if (whisper?.cueId === cueId) this.takeOver(whisper)
    })
    useWhisperStore.subscribe((state) => {
      for (const whisper of [...this.whispers.values()]) {
        // Who has no seat any more was deleted: nobody hears it, at the table either
        if (state.status.state === 'on' && !state.status.seats.some((seat) => seat.investigatorId === whisper.investigatorId)) this.forget(whisper)
        else if (!listenerOf(state, whisper.investigatorId)) this.takeOver(whisper)
      }
    })
  }

  static getInstance(): BoutSoundsClass {
    if (!BoutSoundsClass.instance) {
      BoutSoundsClass.instance = new BoutSoundsClass()
    }
    return BoutSoundsClass.instance
  }

  /** `isResumed`: the bout was already happening, so it does not strike as it begins. */
  start(investigatorId: number, kind: BoutKind, { isResumed = false } = {}): void {
    this.silence(investigatorId, 0.3)
    clearTimeout(this.playing.get(investigatorId)?.timer)
    // The newest goes to the end
    this.playing.delete(investigatorId)
    const bout: Playing = { kind, startedAt: AudioEngine.currentTime, wait: '' }
    this.playing.set(investigatorId, bout)
    BoutMix.hold(investigatorId, kind, ATTACK_SECONDS)
    BoutMusic.hold(investigatorId, kind)
    const hasOpening = !isResumed && !this.isHeld
    if (hasOpening) {
      // Never late and never missing
      if (routingOf(investigatorId) !== 'private') this.makeRoom()
      this.strike(investigatorId, kind, OPENING_SECONDS, 'opening')
    }
    this.schedule(investigatorId, bout, hasOpening ? StingerPools.effectOf(kind).first_wait_s : undefined)
  }

  /** `isCut`: the bout never happened. */
  end(investigatorId: number, { isCut = false } = {}): void {
    this.finish(investigatorId, isCut ? CUT_SECONDS : 1.5, isCut ? CUT_SECONDS : RETURN_SECONDS)
  }

  /** While the vacuum lasts, no sting starts. */
  hold(isHeld: boolean): void {
    if (isHeld === this.isHeld) return
    this.isHeld = isHeld
    for (const [id, bout] of this.playing) {
      if (isHeld) {
        clearTimeout(bout.timer)
        this.silence(id, CUT_SECONDS)
      } else {
        this.schedule(id, bout)
      }
    }
  }

  suspend(): void {
    this.endAll(0.3, 0.5)
    this.isHeld = false
  }

  private endAll(fadeSeconds: number, returnSeconds: number): void {
    for (const id of [...this.playing.keys()]) this.finish(id, fadeSeconds, returnSeconds)
  }

  private finish(investigatorId: number, fadeSeconds: number, returnSeconds: number): void {
    const bout = this.playing.get(investigatorId)
    if (!bout) return
    clearTimeout(bout.timer)
    this.playing.delete(investigatorId)
    this.silence(investigatorId, fadeSeconds)
    BoutMix.release(investigatorId, returnSeconds)
    BoutMusic.release(investigatorId, fadeSeconds, returnSeconds)
  }

  private silence(investigatorId: number, fadeSeconds: number): void {
    for (const sting of this.sounding) if (sting.investigatorId === investigatorId) sting.sound.stop(fadeSeconds)
    this.sounding = this.sounding.filter((sting) => sting.investigatorId !== investigatorId)
    const whisper = this.whispers.get(investigatorId)
    if (!whisper) return
    this.forget(whisper)
    // Without an id yet, it is stopped when the confirmation comes
    if (whisper.cueId !== null) stopWhisper(investigatorId, whisper.cueId)
  }

  private schedule(investigatorId: number, bout: Playing, seconds?: number): void {
    clearTimeout(bout.timer)
    bout.wait = waitKey(bout.kind)
    if (seconds === undefined) bout.dueAt = undefined
    if (this.isHeld) return
    const wait = seconds ?? boutWait(StingerPools.effectOf(bout.kind), AudioEngine.currentTime - bout.startedAt, StingerPools.random())
    bout.timer = setTimeout(() => {
      bout.dueAt ??= AudioEngine.currentTime
      const hasRoom = this.hasRoomFor(investigatorId, bout.dueAt)
      if (hasRoom) this.strike(investigatorId, bout.kind, BURST_SECONDS, 'after')
      this.schedule(investigatorId, bout, hasRoom ? undefined : RETRY_SECONDS)
    }, wait * 1000)
  }

  /** Who has waited longer goes first, or two bouts could take every turn. A private sting takes no turn of the table. */
  private hasRoomFor(investigatorId: number, dueAt: number): boolean {
    const isSounding = (id: number) => this.whispers.has(id) || this.sounding.some((sting) => sting.investigatorId === id)
    if (isSounding(investigatorId)) return false
    if (routingOf(investigatorId) === 'private') return true
    const isAhead = ([id, other]: [number, Playing]) =>
      other.dueAt !== undefined && other.dueAt < dueAt && !isSounding(id) && routingOf(id) !== 'private'
    return this.sounding.length < MAX_SOUNDING
      && AudioEngine.currentTime - this.lastStingAt >= MIN_GAP_SECONDS
      && ![...this.playing].some(isAhead)
  }

  /** An older sting at the table gives its place to one that cannot wait. */
  private makeRoom(): void {
    const extra = Math.max(0, this.sounding.length - MAX_SOUNDING + 1)
    for (const { sound } of this.sounding.splice(0, extra)) sound.stop(0.3)
  }

  private strike(investigatorId: number, kind: BoutKind, seconds: number, moment: BoutMoment): void {
    const sting = drawSting(kind, { moment })
    if (!sting) return
    const routing = routingOf(investigatorId)
    if (routing !== 'private') this.playAtTable(investigatorId, sting, seconds)
    if (routing !== 'table') void this.whisper(investigatorId, sting, cueOf(sting, kind, seconds), seconds, routing === 'private')
  }

  private playAtTable(investigatorId: number, sting: DrawnSting, seconds: number): void {
    const sound = playDrawnSting(sting, AudioEngine.bus.madnessBus, {
      seconds,
      onEnded: () => {
        this.sounding = this.sounding.filter((sting) => sting.sound !== sound)
      }
    })
    this.lastStingAt = AudioEngine.currentTime
    this.sounding.push({ investigatorId, sound })
  }

  private async whisper(investigatorId: number, sting: DrawnSting, cue: WhisperCue, seconds: number, isPrivate: boolean): Promise<void> {
    const whisper: Whisper = { investigatorId, sting, seconds, isPrivate, cueId: null }
    this.whispers.set(investigatorId, whisper)
    const { cueId, wasStopped } = await sendWhisper(investigatorId, cue)
    if (this.whispers.get(investigatorId) !== whisper) {
      // Stopped, or taken by the table, while the phone was answering
      if (cueId !== null) stopWhisper(investigatorId, cueId)
      return
    }
    if (wasStopped) {
      this.forget(whisper)
      return
    }
    if (cueId === null || cueId === whisper.lostCueId) {
      this.takeOver(whisper)
      return
    }
    whisper.cueId = cueId
    const length = cue.kind === 'bout' || !sting.file ? seconds : lengthOf(sting.file)
    whisper.timer = setTimeout(() => {
      this.forget(whisper)
      // The clip was cut to this length, and the phone has the whole file
      if (length >= MAX_STING_SECONDS) stopWhisper(investigatorId, cueId)
    }, length * 1000)
  }

  /** The phone does not play it. In the map, its bout is still going on and nothing holds it. */
  private takeOver(whisper: Whisper): void {
    this.forget(whisper)
    if (!whisper.isPrivate) return
    this.makeRoom()
    this.playAtTable(whisper.investigatorId, whisper.sting, whisper.seconds)
  }

  private forget(whisper: Whisper): void {
    clearTimeout(whisper.timer)
    this.whispers.delete(whisper.investigatorId)
  }
}

export const BoutSounds = BoutSoundsClass.getInstance()
