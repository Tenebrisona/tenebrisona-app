import { AudioEngine } from './AudioEngine'

/**
 * The way of the recorded lines into the voiceBus. The vacuum closes it, and
 * leaves the rest of the bus open for the live microphone and for its own hum.
 */
export const recordedVoice = new GainNode(AudioEngine.ctx)
recordedVoice.connect(AudioEngine.bus.voiceBus)

// Between two lines it has no input, and Chromium would lose its ramps: see AudioEngine
const awake = new ConstantSourceNode(AudioEngine.ctx, { offset: 0 })
awake.connect(recordedVoice)
awake.start()
