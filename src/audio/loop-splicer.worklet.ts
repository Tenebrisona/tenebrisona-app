import { LoopSplicer } from './LoopSplicer'
import type { SplicerCommand } from './LoopSplicer'

// The global names of an audio worklet, which the DOM types do not have
declare const sampleRate: number
declare const currentFrame: number
declare class AudioWorkletProcessor {
  readonly port: MessagePort
}
declare function registerProcessor(name: string, processor: new () => AudioWorkletProcessor): void

registerProcessor(
  'loop-splicer',
  class extends AudioWorkletProcessor {
    private readonly splicer = new LoopSplicer(sampleRate, (event) => this.port.postMessage(event))

    constructor() {
      super()
      this.port.onmessage = ({ data }: MessageEvent<SplicerCommand>) => this.splicer.handle(data)
    }

    process(inputs: Float32Array[][], [output]: Float32Array[][]): boolean {
      this.splicer.process(inputs, output, currentFrame)
      return true
    }
  }
)
