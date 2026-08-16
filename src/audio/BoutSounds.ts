import { AssetPlayer } from './AssetPlayer'
import { AudioEngine } from './AudioEngine'
import { BoutMix } from './BoutMix'
import { between } from './sounds'
import type { SoundHandle } from './sounds'
import { CUT_SECONDS, playSting } from './sting'
import { StingerPools } from './StingerPools'
import type { BoutKind } from '../shared/types/sanity.types'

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
  /** The wait in use, to notice when the Keeper changes it. */
  wait: string
  timer?: ReturnType<typeof setTimeout>
  /** Time of the context when its next sting should have started, while there is no room for it. */
  dueAt?: number
}

const waitKey = (kind: BoutKind) => {
  const { min_interval_s, max_interval_s } = StingerPools.effectOf(kind)
  return `${min_interval_s}-${max_interval_s}`
}

/**
 * BoutSounds — Surtos de Loucura. For as long as a bout lasts, it deforms the
 * soundtrack and strikes now and then with a file of its pool, or with a burst of
 * the sound of the app.
 *
 * "Parar tudo" silences the bouts of that moment for good: they give the soundtrack
 * back, and only a new bout is heard. The vacuum holds the stings, and leaves the
 * deformation for when the sound returns. The pause of the session only stops its clock.
 */
class BoutSoundsClass {
  private static instance: BoutSoundsClass
  /** By investigator, oldest first. */
  private readonly playing = new Map<number, Playing>()
  /** The stings heard now, oldest first. */
  private sounding: { investigatorId: number; sound: SoundHandle }[] = []
  /** Time of the context. */
  private lastStingAt = -Infinity
  private isHeld = false

  private constructor() {
    AssetPlayer.onStopAll(() => this.endAll(CUT_SECONDS, 0.5))
    StingerPools.onChange(() => {
      for (const [id, bout] of this.playing) if (bout.wait !== waitKey(bout.kind)) this.schedule(id, bout)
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
    const bout: Playing = { kind, wait: '' }
    this.playing.set(investigatorId, bout)
    BoutMix.hold(investigatorId, kind, ATTACK_SECONDS)
    if (!isResumed && !this.isHeld) {
      // Never late and never missing: an older sting makes room for it
      for (const { sound } of this.sounding.splice(0, this.sounding.length - MAX_SOUNDING + 1)) sound.stop(0.3)
      this.strike(investigatorId, kind, OPENING_SECONDS)
    }
    this.schedule(investigatorId, bout)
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
  }

  private silence(investigatorId: number, fadeSeconds: number): void {
    for (const sting of this.sounding) if (sting.investigatorId === investigatorId) sting.sound.stop(fadeSeconds)
    this.sounding = this.sounding.filter((sting) => sting.investigatorId !== investigatorId)
  }

  private schedule(investigatorId: number, bout: Playing, seconds?: number): void {
    clearTimeout(bout.timer)
    bout.wait = waitKey(bout.kind)
    if (seconds === undefined) bout.dueAt = undefined
    if (this.isHeld) return
    const { min_interval_s, max_interval_s } = StingerPools.effectOf(bout.kind)
    bout.timer = setTimeout(() => {
      bout.dueAt ??= AudioEngine.currentTime
      const hasRoom = this.hasRoomFor(investigatorId, bout.dueAt)
      if (hasRoom) this.strike(investigatorId, bout.kind, BURST_SECONDS)
      this.schedule(investigatorId, bout, hasRoom ? undefined : RETRY_SECONDS)
    }, (seconds ?? between(StingerPools.random, min_interval_s, max_interval_s)) * 1000)
  }

  /** Who has waited longer goes first, or two bouts could take every turn. */
  private hasRoomFor(investigatorId: number, dueAt: number): boolean {
    const isSounding = (id: number) => this.sounding.some((sting) => sting.investigatorId === id)
    const isAhead = ([id, other]: [number, Playing]) => other.dueAt !== undefined && other.dueAt < dueAt && !isSounding(id)
    return this.sounding.length < MAX_SOUNDING
      && !isSounding(investigatorId)
      && AudioEngine.currentTime - this.lastStingAt >= MIN_GAP_SECONDS
      && ![...this.playing].some(isAhead)
  }

  private strike(investigatorId: number, kind: BoutKind, seconds: number): void {
    const sound = playSting(kind, AudioEngine.bus.madnessBus, {
      seconds,
      onEnded: () => {
        this.sounding = this.sounding.filter((sting) => sting.sound !== sound)
      }
    })
    if (!sound) return
    this.lastStingAt = AudioEngine.currentTime
    this.sounding.push({ investigatorId, sound })
  }
}

export const BoutSounds = BoutSoundsClass.getInstance()
