/** 20 ms, which is one packet of the call. */
export const FRAMES_PER_SECOND = 50
/** Under -100 dB nobody hears anything. */
const SILENCE = 1e-5
/** The tail of a reverb still goes, and the encoder ends without a click. */
const SILENT_BLOCKS = FRAMES_PER_SECOND

/**
 * Joins what the audio thread renders, 128 samples at a time, in blocks of 20 ms: the left channel and then
 * the right one, as an `f32-planar` AudioData. After one second of silence it gives nothing until a sound comes.
 */
export class DiscordFramer {
  readonly blockSize: number
  private block: Float32Array<ArrayBuffer>
  private filled = 0
  private isLoud = false
  private silentBlocks = SILENT_BLOCKS
  private readonly onBlock: (block: Float32Array<ArrayBuffer>) => void

  constructor(sampleRate: number, onBlock: (block: Float32Array<ArrayBuffer>) => void) {
    this.blockSize = Math.round(sampleRate / FRAMES_PER_SECOND)
    this.block = new Float32Array(this.blockSize * 2)
    this.onBlock = onBlock
  }

  /** `input` has no channel while nothing plays. */
  process(input: readonly Float32Array[], length: number): void {
    const left = input[0]
    const right = input[1] ?? left
    for (let i = 0; i < length; i++) {
      const l = left ? left[i] : 0
      const r = right ? right[i] : 0
      this.block[this.filled] = l
      this.block[this.blockSize + this.filled] = r
      if (l > SILENCE || l < -SILENCE || r > SILENCE || r < -SILENCE) this.isLoud = true
      if (++this.filled === this.blockSize) this.finishBlock()
    }
  }

  private finishBlock(): void {
    this.silentBlocks = this.isLoud ? 0 : this.silentBlocks + 1
    if (this.silentBlocks <= SILENT_BLOCKS) {
      const done = this.block
      // The page receives this one without a copy
      this.block = new Float32Array(this.blockSize * 2)
      this.onBlock(done)
    }
    this.filled = 0
    this.isLoud = false
  }
}
