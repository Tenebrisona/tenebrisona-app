import { AudioEngine } from './AudioEngine'
import { rampTo } from './ramp'
import { effectiveSubmixGain, SUBMIX_CHANNELS, SUBMIX_RAMPS, submixRampSeconds } from '../state/submix-rules'
import type { SubmixChannel, SubmixState } from '../state/submix-rules'

/** The effects of a bus come after these inputs, so Sanity, bouts, the voice and the Vácuo go on over all that enters it. */
const BUS_OF = { music: 'ambientBus', ambience: 'ambientBus', sfx: 'sfxBus' } as const satisfies Record<SubmixChannel, string>

/**
 * Submix — the volume of the music, of the ambiences and of the effects of the Keeper, each before its bus:
 *
 *   musicInput ───┐
 *   ambienceInput ┴→ soundtrack ┬→ ambientBus → inserted effects
 *   boutInput ──────────────────┘
 *   sfxInput ──────→ sfxBus     → inserted effects
 *
 * `soundtrack` is only closed while the music of a bout is heard, which comes in by an input of its own and follows
 * the volume of the music.
 *
 * The layers of the Mythos Meter and the sounds of the interface go straight to the sfxBus, and the previews of
 * the editor to the bus of their type: none of them belongs to the table's mix.
 */
class SubmixClass {
  private static instance: SubmixClass
  private readonly inputs: Record<SubmixChannel, GainNode>
  /** For the music of a bout, which plays in the place of the soundtrack. */
  readonly boutInput: GainNode
  private readonly soundtrack: GainNode
  /** Null until the first state, which is taken at once. Before it, everything is heard. */
  private state: SubmixState | null = null
  /** When the last ramp of each channel is over. */
  private readonly settledAt: Record<SubmixChannel, number> = { music: 0, ambience: 0, sfx: 0 }
  private readonly listeners = new Set<() => void>()

  private constructor() {
    const { ctx, bus } = AudioEngine
    // Between two sounds an input has no source, and Chromium would lose its ramps: see AudioEngine
    const awake = new ConstantSourceNode(ctx, { offset: 0 })
    const make = (to: AudioNode) => {
      const input = new GainNode(ctx)
      input.connect(to)
      awake.connect(input)
      return input
    }
    this.soundtrack = make(bus[BUS_OF.music])
    this.boutInput = make(bus[BUS_OF.music])
    this.inputs = { music: make(this.soundtrack), ambience: make(this.soundtrack), sfx: make(bus[BUS_OF.sfx]) }
    awake.start()
  }

  static getInstance(): SubmixClass {
    if (!SubmixClass.instance) {
      SubmixClass.instance = new SubmixClass()
    }
    return SubmixClass.instance
  }

  inputFor(channel: SubmixChannel): GainNode {
    return this.inputs[channel]
  }

  /** The musics and the ambiences of the table go on in silence, or are heard again. */
  cover(isCovered: boolean, seconds: number): void {
    rampTo(this.soundtrack.gain, isCovered ? 0 : 1, seconds)
  }

  /** False when the Keeper took the channel to silence. */
  isHeard(channel: SubmixChannel): boolean {
    return this.state === null || effectiveSubmixGain(channel, this.state) > 0
  }

  /** For when a channel goes to silence or comes back. */
  onHeardChange = (listener: () => void): (() => void) => {
    this.listeners.add(listener)
    return () => this.listeners.delete(listener)
  }

  apply({ volumes, muted, dialogueMode }: SubmixState): void {
    const before = this.state
    const now = { volumes, muted, dialogueMode }
    const wasHeard = SUBMIX_CHANNELS.map((channel) => this.isHeard(channel))
    this.state = now
    for (const channel of SUBMIX_CHANNELS) this.move(channel, before, now)
    if (SUBMIX_CHANNELS.some((channel, i) => this.isHeard(channel) !== wasHeard[i])) this.listeners.forEach((listener) => listener())
  }

  private move(channel: SubmixChannel, before: SubmixState | null, now: SubmixState): void {
    const gains = [this.inputs[channel], ...(channel === 'music' ? [this.boutInput] : [])].map(({ gain }) => gain)
    const value = effectiveSubmixGain(channel, now)
    if (!before) {
      for (const gain of gains) gain.value = value
      return
    }
    // A channel that did not change keeps the ramp that it is in
    if (value === effectiveSubmixGain(channel, before)) return
    const time = AudioEngine.currentTime
    const ramp = submixRampSeconds(channel, before, now)
    // A slider moved in the middle of a fade does not cut it short. A mute does: it always takes its own time
    const seconds = ramp === SUBMIX_RAMPS.slider ? Math.max(ramp, this.settledAt[channel] - time) : ramp
    this.settledAt[channel] = time + seconds
    for (const gain of gains) rampTo(gain, value, seconds)
  }
}

export const Submix = SubmixClass.getInstance()
