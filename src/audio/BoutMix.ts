import { AudioEngine } from './AudioEngine'
import { BusGate } from './BusGate'
import { glideTo, rampTo } from './ramp'
import { softClipper } from './sounds'
import { StingerPools } from './StingerPools'
import type { BoutEffect } from '../shared/psychological'
import type { BoutKind } from '../shared/types/sanity.types'

type Mix = Pick<BoutEffect, 'level' | 'cutoff_hz' | 'distortion'>

const CLEAN: Mix = { level: 1, cutoff_hz: 20_000, distortion: 0 }
/** A change of the Keeper is heard while the control moves. */
const FOLLOW_SECONDS = 0.1

/** BoutMix — what the bouts do to the soundtrack. The newest of those who hold it decides. */
class BoutMixClass {
  private static instance: BoutMixClass
  /** By investigator, or by 'preview', oldest first. */
  private readonly holders = new Map<number | 'preview', BoutKind>()
  private readonly levels = { ambientBus: new BusGate(['ambientBus']), sfxBus: new BusGate(['sfxBus']) }
  private readonly filters: Record<'ambientBus' | 'sfxBus', BiquadFilterNode>
  private readonly clean: GainNode
  private readonly dirty: GainNode
  /** The music of a bout is in the place of the soundtrack, and plays as it is. The effects are still deformed. */
  private isCovered = false

  private constructor() {
    const { ctx } = AudioEngine
    const filterOf = (bus: 'ambientBus' | 'sfxBus') => {
      const filter = new BiquadFilterNode(ctx, { type: 'lowpass', frequency: CLEAN.cutoff_hz })
      AudioEngine.insertEffect(bus, filter)
      return filter
    }
    this.filters = { ambientBus: filterOf('ambientBus'), sfxBus: filterOf('sfxBus') }

    const input = new GainNode(ctx)
    const output = new GainNode(ctx)
    this.clean = new GainNode(ctx)
    this.dirty = new GainNode(ctx, { gain: 0 })
    input.connect(this.clean).connect(output)
    // Driven hard, then brought back to about the same loudness
    input.connect(new GainNode(ctx, { gain: 6 })).connect(softClipper(ctx, 1)).connect(this.dirty).connect(output)
    AudioEngine.insertEffect('ambientBus', input, output)

    StingerPools.onChange(() => {
      if (this.holders.size > 0) this.apply(FOLLOW_SECONDS)
    })
  }

  static getInstance(): BoutMixClass {
    if (!BoutMixClass.instance) {
      BoutMixClass.instance = new BoutMixClass()
    }
    return BoutMixClass.instance
  }

  hold(holder: number | 'preview', kind: BoutKind, seconds: number): void {
    this.holders.delete(holder)
    this.holders.set(holder, kind)
    this.apply(seconds)
  }

  /** Gives the soundtrack back to the one before, or clean. */
  release(holder: number | 'preview', seconds: number): void {
    if (this.holders.delete(holder)) this.apply(seconds)
  }

  setCovered(isCovered: boolean, seconds: number): void {
    if (isCovered === this.isCovered) return
    this.isCovered = isCovered
    this.apply(seconds)
  }

  private apply(seconds: number): void {
    const kind = [...this.holders.values()].at(-1)
    const effects: Mix = kind ? StingerPools.effectOf(kind) : CLEAN
    const soundtrack = this.isCovered ? CLEAN : effects
    for (const [bus, mix] of [['ambientBus', soundtrack], ['sfxBus', effects]] as const) {
      this.levels[bus].to(mix.level, seconds)
      glideTo(this.filters[bus].frequency, mix.cutoff_hz, seconds)
    }
    const { distortion } = soundtrack
    rampTo(this.clean.gain, 1 - distortion, seconds)
    rampTo(this.dirty.gain, distortion * 0.5, seconds)
  }
}

export const BoutMix = BoutMixClass.getInstance()
