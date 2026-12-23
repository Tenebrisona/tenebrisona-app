import { AudioEngine } from './AudioEngine'
import { createDuckingSidechain } from './ducking-sidechain'
import type { DuckingSettings, DuckingSidechain } from './ducking-sidechain'

/**
 * VoiceDucking — lowers the ambientBus while the Keeper speaks, through a gain of
 * its own. Effects and madness stay where they are.
 */
class VoiceDuckingClass {
  private static instance: VoiceDuckingClass
  private readonly sidechain: DuckingSidechain

  private constructor() {
    const { ctx, bus } = AudioEngine
    const gate = ctx.createGain()
    AudioEngine.insertEffect('ambientBus', gate)
    this.sidechain = createDuckingSidechain(ctx)
    this.sidechain.output.connect(gate.gain)
    bus.ambientBus.connect(this.sidechain.music)
    bus.sfxBus.connect(this.sidechain.others)
    bus.madnessBus.connect(this.sidechain.others)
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
