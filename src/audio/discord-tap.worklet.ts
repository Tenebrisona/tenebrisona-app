import { DiscordFramer } from './discord-framer'

// The global names of an audio worklet, which the DOM types do not have
declare const sampleRate: number
declare class AudioWorkletProcessor {
  readonly port: MessagePort
}
declare function registerProcessor(name: string, processor: new () => AudioWorkletProcessor): void

registerProcessor(
  'discord-tap',
  class extends AudioWorkletProcessor {
    private readonly framer = new DiscordFramer(sampleRate, (block) => this.port.postMessage(block, [block.buffer]))
    private isOver = false

    constructor() {
      super()
      this.port.onmessage = () => {
        this.isOver = true
      }
    }

    process([input]: Float32Array[][], [output]: Float32Array[][]): boolean {
      this.framer.process(input, output[0].length)
      return !this.isOver
    }
  }
)
