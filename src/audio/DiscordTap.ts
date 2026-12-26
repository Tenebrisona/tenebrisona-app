import { AudioEngine } from './AudioEngine'
import type { BroadcastOptions } from './AudioEngine'
import tapUrl from './discord-tap.worklet.ts?worker&url'

const BITRATE = 128_000
const PACKET_US = 20_000
/** Half a second of sound that the encoder has not touched yet: more would only arrive too late. */
const MOST_WAITING = 25

/** Discord only takes 48 kHz. The encoder of Chromium converts the rate of the device by itself. */
const configOf = (sampleRate: number): AudioEncoderConfig => ({
  codec: 'opus', sampleRate, numberOfChannels: 2, bitrate: BITRATE, bitrateMode: 'variable',
  // `signal` is newer than the types of the DOM
  opus: { format: 'opus', frameDuration: PACKET_US, application: 'audio', signal: 'music' } as OpusEncoderConfig
})

interface Running {
  node: AudioWorkletNode
  encoder: AudioEncoder
}

/**
 * DiscordTap — what the call hears: the sum of the app, in packets of stereo Opus of 20 ms. The nodes, the
 * worklet and the encoder exist only between `start` and `stop`.
 */
class DiscordTapClass {
  private static instance: DiscordTapClass
  private loading: Promise<void> | null = null
  /** Null while it is stopped. */
  private options: BroadcastOptions | null = null
  private running: Running | null = null
  private turn = 0

  static getInstance(): DiscordTapClass {
    DiscordTapClass.instance ??= new DiscordTapClass()
    return DiscordTapClass.instance
  }

  /**
   * `onPacket` receives each packet, and `onFailure` is called at most once, after which nothing runs. Started
   * again, it keeps the first two.
   */
  async start(options: BroadcastOptions, onPacket: (packet: Uint8Array) => void, onFailure: (error: unknown) => void): Promise<void> {
    if (this.options) return this.update(options)
    this.options = options
    const mine = ++this.turn
    const fail = (error: unknown) => {
      if (mine !== this.turn) return
      this.stop()
      onFailure(error)
    }
    try {
      const config = configOf(AudioEngine.ctx.sampleRate)
      const { supported } = await AudioEncoder.isConfigSupported(config)
      if (!supported) throw new Error('This computer cannot encode Opus')
      await this.load()
      if (mine !== this.turn) return
      this.running = this.run(config, onPacket, fail)
      void AudioEngine.resume()
    } catch (error) {
      fail(error)
    }
  }

  /** Does nothing while it is stopped. */
  update(options: BroadcastOptions): void {
    if (!this.options) return
    this.options = options
    // Before the encoder is ready, the table is still the only one that hears
    if (this.running) AudioEngine.setBroadcast(options)
  }

  stop(): void {
    this.turn++
    this.options = null
    AudioEngine.setBroadcast(null)
    if (!this.running) return
    const { node, encoder } = this.running
    this.running = null
    node.port.onmessage = null
    // Without this, its processor would go on for as long as the context
    node.port.postMessage('stop')
    node.port.close()
    node.disconnect()
    if (encoder.state !== 'closed') encoder.close()
  }

  private load(): Promise<void> {
    this.loading ??= AudioEngine.ctx.audioWorklet.addModule(tapUrl).catch((error: unknown) => {
      this.loading = null
      throw error
    })
    return this.loading
  }

  private run(config: AudioEncoderConfig, onPacket: (packet: Uint8Array) => void, fail: (error: unknown) => void): Running {
    const { ctx } = AudioEngine
    const encoder = new AudioEncoder({
      output: (chunk) => {
        const packet = new Uint8Array(chunk.byteLength)
        chunk.copyTo(packet)
        onPacket(packet)
      },
      error: fail
    })
    encoder.configure(config)
    const node = new AudioWorkletNode(ctx, 'discord-tap', {
      numberOfInputs: 1, numberOfOutputs: 1, outputChannelCount: [1], channelCount: 2, channelCountMode: 'explicit'
    })
    let frames = 0
    node.port.onmessage = ({ data }: MessageEvent<Float32Array<ArrayBuffer>>) => {
      const numberOfFrames = data.length / 2
      const timestamp = Math.round((frames / ctx.sampleRate) * 1e6)
      frames += numberOfFrames
      if (encoder.state !== 'configured' || encoder.encodeQueueSize > MOST_WAITING) return
      const block = new AudioData({ format: 'f32-planar', sampleRate: ctx.sampleRate, numberOfFrames, numberOfChannels: 2, timestamp, data })
      encoder.encode(block)
      block.close()
    }
    AudioEngine.setBroadcast(this.options)!.connect(node)
    // It only gives silence. Chromium does not run a node that leads nowhere
    node.connect(ctx.destination)
    return { node, encoder }
  }
}

export const DiscordTap = DiscordTapClass.getInstance()
