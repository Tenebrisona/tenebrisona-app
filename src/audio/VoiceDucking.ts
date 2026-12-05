import { AudioEngine } from './AudioEngine'
import { chaseLayers } from './ChaseAudio'
import { createDuckingSidechain } from './ducking-sidechain'
import { mythosLayers } from './MythosLayers'
// Effects go in series in the order they load. These must come first, so that the
// detector is after them and hears what the speakers play, not what they silence.
// ChaseAudio, above, is one of them.
import './BoutSounds'
import './MythosScheduler'
import './PushSuspense'
import './SanityDistortion'
import type { DuckingSettings, DuckingSidechain } from './ducking-sidechain'

/** The Web Audio API silences a loop without a delay, and the detector hears the layers after this gain. */
const LOOP_SECONDS = 0.005

/**
 * VoiceDucking — lowers the ambientBus, the layers of the Mythos Meter and the loops of a
 * chase while the Keeper speaks, through a gain of its own on each. Effects and madness stay where they are.
 */
class VoiceDuckingClass {
  private static instance: VoiceDuckingClass
  private readonly sidechain: DuckingSidechain

  private constructor() {
    const { ctx } = AudioEngine
    this.sidechain = createDuckingSidechain(ctx)
    const music = ctx.createGain()
    const gate = ctx.createGain()
    music.connect(gate)
    music.connect(this.sidechain.music)
    this.sidechain.output.connect(gate.gain)
    AudioEngine.insertEffect('ambientBus', music, gate)
    const late = this.sidechain.output.connect(new DelayNode(ctx, { delayTime: LOOP_SECONDS }))
    for (const layers of [mythosLayers, chaseLayers]) late.connect(layers.gain)
    for (const bus of ['sfxBus', 'madnessBus'] as const) {
      const heard = ctx.createGain()
      heard.connect(this.sidechain.others)
      AudioEngine.insertEffect(bus, heard)
    }
  }

  static getInstance(): VoiceDuckingClass {
    if (!VoiceDuckingClass.instance) {
      VoiceDuckingClass.instance = new VoiceDuckingClass()
    }
    return VoiceDuckingClass.instance
  }

  /** Takes the microphone as it comes, before the transformation. Whoever opened it also disconnects it. */
  listen(microphone: AudioNode): void {
    microphone.connect(this.sidechain.microphone)
    this.sidechain.open()
  }

  /** The microphone is closing. The music comes back by itself. */
  stopListening(): void {
    this.sidechain.close()
  }

  apply = (settings: DuckingSettings): void => {
    this.sidechain.set(settings)
  }
}

export const VoiceDucking = VoiceDuckingClass.getInstance()
