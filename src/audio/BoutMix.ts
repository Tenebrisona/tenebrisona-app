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
  private readonly level = new BusGate(['ambientBus', 'sfxBus'])
  private readonly filters: BiquadFilterNode[]
  private readonly clean: GainNode
  private readonly dirty: GainNode

  private constructor() {
    const { ctx } = AudioEngine
    this.filters = (['ambientBus', 'sfxBus'] as const).map((bus) => {
      const filter = new BiquadFilterNode(ctx, { type: 'lowpass', frequency: CLEAN.cutoff_hz })
      AudioEngine.insertEffect(bus, filter)
      return filter
    })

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

  private apply(seconds: number): void {
    const kind = [...this.holders.values()].at(-1)
    const { level, cutoff_hz, distortion } = kind ? StingerPools.effectOf(kind) : CLEAN
    this.level.to(level, seconds)
    this.filters.forEach((filter) => glideTo(filter.frequency, cutoff_hz, seconds))
    rampTo(this.clean.gain, 1 - distortion, seconds)
    rampTo(this.dirty.gain, distortion * 0.5, seconds)
  }
}

export const BoutMix = BoutMixClass.getInstance()
