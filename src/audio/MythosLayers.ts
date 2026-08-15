import { AudioEngine } from './AudioEngine'

/**
 * The way of the layers of the Mythos Meter into the sfxBus. VoiceDucking lowers it
 * while the Keeper speaks, and leaves the effects of the Keeper as loud as they were.
 */
export const mythosLayers = new GainNode(AudioEngine.ctx)
mythosLayers.connect(AudioEngine.bus.sfxBus)
