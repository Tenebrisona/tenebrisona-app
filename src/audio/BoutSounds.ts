import { AudioEngine } from './AudioEngine'
import { BusGate } from './BusGate'
import { glideTo, rampTo } from './ramp'
import {
  playGlassShard, playImpact, playSobbingWind, softClipper, startFootsteps, startHeartbeat, startIndustrialPulse,
  startResidualHum, startTinnitus, startWhispers
} from './sounds'
import type { SoundHandle } from './sounds'
import type { Bout, BoutKind } from '../shared/types/sanity.types'

/** The rest of the soundtrack during a bout. */
interface Mix {
  /** Volume of the music and the effects. */
  level: number
  /** Low-pass over everything, in Hz. */
  cutoff: number
  /** Heavy distortion on the music, from 0 to 1. */
  distortion: number
}

interface Signature {
  mix: Partial<Mix>
  play: (ctx: AudioContext, to: AudioNode, seconds: number) => SoundHandle[]
}

const CLEAN: Mix = { level: 1, cutoff: 20000, distortion: 0 }
const RETURN_SECONDS = 3

/** Each result of the table sounds like what the investigator lives. */
const SIGNATURES: Record<BoutKind, Signature> = {
  // Everything goes away, and nothing is left to remember
  amnesia: {
    mix: { level: 0.04, cutoff: 300 },
    play: (ctx, to) => [startResidualHum(ctx, to), startWhispers(ctx, to, { sparse: true })]
  },
  psychosomatic_disability: {
    mix: { level: 0.5, cutoff: 180 },
    play: (ctx, to) => [startTinnitus(ctx, to)]
  },
  violence: {
    mix: { distortion: 1 },
    play: (ctx, to) => [startHeartbeat(ctx, to, { bpm: 180, drive: 1 })]
  },
  // Dead silence, and fast steps around the table
  paranoia: {
    mix: { level: 0 },
    play: (ctx, to, seconds) => [startFootsteps(ctx, to, { seconds })]
  },
  significant_person: {
    mix: { level: 0.25, cutoff: 900 },
    play: (ctx, to, seconds) => [playSobbingWind(ctx, to, { seconds }), startWhispers(ctx, to, { sparse: true })]
  },
  faint: {
    mix: { level: 0.12, cutoff: 200 },
    play: (ctx, to) => [playImpact(ctx, to), startHeartbeat(ctx, to, { bpm: 44 })]
  },
  flee: {
    mix: { distortion: 0.7 },
    play: (ctx, to) => [startHeartbeat(ctx, to, { bpm: 180, drive: 0.7, breath: true })]
  },
  hysteria: {
    mix: { level: 0.4 },
    play: (ctx, to, seconds) => [
      playGlassShard(ctx, to),
      playSobbingWind(ctx, to, { seconds }),
      startWhispers(ctx, to, { sharp: true })
    ]
  },
  phobia: {
    mix: { level: 0.3, cutoff: 1200 },
    play: (ctx, to) => [startHeartbeat(ctx, to, { bpm: 140, breath: true }), startWhispers(ctx, to, { sharp: true })]
  },
  mania: {
    mix: { distortion: 0.4 },
    play: (ctx, to) => [startIndustrialPulse(ctx, to, { bpm: 150 }), startWhispers(ctx, to, { sharp: true })]
  }
}

/** A short burst: longer for longer bouts, from 8 to 26 seconds. */
const secondsOf = ({ rounds }: Bout) => 6 + rounds * 2

interface Playing {
  mix: Mix
  sounds: SoundHandle[]
  timer: ReturnType<typeof setTimeout>
}

/** BoutSounds — Surtos de Loucura. The newest bout decides how the soundtrack sounds. */
class BoutSoundsClass {
  private static instance: BoutSoundsClass
  /** By investigator, oldest first. */
  private readonly playing = new Map<number, Playing>()
  private readonly level = new BusGate(['ambientBus', 'sfxBus'])
  private readonly filters: BiquadFilterNode[]
  private readonly clean: GainNode
  private readonly dirty: GainNode

  private constructor() {
    const { ctx } = AudioEngine
    this.filters = (['ambientBus', 'sfxBus'] as const).map((bus) => {
      const filter = new BiquadFilterNode(ctx, { type: 'lowpass', frequency: CLEAN.cutoff })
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
  }

  static getInstance(): BoutSoundsClass {
    if (!BoutSoundsClass.instance) {
      BoutSoundsClass.instance = new BoutSoundsClass()
    }
    return BoutSoundsClass.instance
  }

  start(investigatorId: number, bout: Bout): void {
    this.end(investigatorId)
    const seconds = secondsOf(bout)
    const { mix, play } = SIGNATURES[bout.kind]
    this.playing.set(investigatorId, {
      mix: { ...CLEAN, ...mix },
      sounds: play(AudioEngine.ctx, AudioEngine.bus.madnessBus, seconds),
      timer: setTimeout(() => this.end(investigatorId), seconds * 1000)
    })
    this.applyMix(0.08)
  }

  end(investigatorId: number, fadeSeconds = 1.5): void {
    const bout = this.playing.get(investigatorId)
    if (!bout) return
    clearTimeout(bout.timer)
    bout.sounds.forEach((sound) => sound.stop(fadeSeconds))
    this.playing.delete(investigatorId)
    this.applyMix(RETURN_SECONDS)
  }

  suspend(): void {
    for (const id of [...this.playing.keys()]) this.end(id, 0.3)
  }

  private applyMix(seconds: number): void {
    const { level, cutoff, distortion } = [...this.playing.values()].at(-1)?.mix ?? CLEAN
    this.level.to(level, seconds)
    this.filters.forEach((filter) => glideTo(filter.frequency, cutoff, seconds))
    rampTo(this.clean.gain, 1 - distortion, seconds)
    rampTo(this.dirty.gain, distortion * 0.5, seconds)
  }
}

export const BoutSounds = BoutSoundsClass.getInstance()
