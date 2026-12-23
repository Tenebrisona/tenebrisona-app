import { AudioEngine } from './AudioEngine'
import { DuckingEnvelope } from './DuckingEnvelope'

/** Lowers the ambientBus while one-shots play, through a gain of its own. */
class DuckingControllerClass {
  private static instance: DuckingControllerClass
  private envelope: DuckingEnvelope

  private constructor() {
    const duckGain = AudioEngine.ctx.createGain()
    AudioEngine.insertEffect('ambientBus', duckGain)
    this.envelope = new DuckingEnvelope(duckGain.gain)
  }

  static getInstance(): DuckingControllerClass {
    if (!DuckingControllerClass.instance) {
      DuckingControllerClass.instance = new DuckingControllerClass()
    }
    return DuckingControllerClass.instance
  }

  duck(durationSeconds: number): void {
    this.envelope.duck(AudioEngine.currentTime, durationSeconds)
  }

  release(): void {
    this.envelope.release(AudioEngine.currentTime)
  }
}

export const DuckingController = DuckingControllerClass.getInstance()
