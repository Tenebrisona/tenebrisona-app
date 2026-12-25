import { AudioEngine } from './AudioEngine'
import { fadeOutOf, roomTail } from './asset-chain'
import { RELEASE_SECONDS, createVoiceChain } from './voice-chain'
import { REVERB_SECONDS } from './voice-dsp'
import { MICROPHONE_LUFS, levelOf, measureVoice } from './voice-loudness'
import { customVoiceId, toVoice } from './voice-presets'
import type { ChainParams } from './voice-presets'
import type { AssetSound } from '../shared/asset-sound'
import type { Asset } from '../shared/types/investigation.types'
import { useVoicesStore } from '../state/voices.store'

/** Of a recorded line that was not measured. */
const TYPICAL_LUFS = -18
/** Long echoes are cut here, already very low. */
const MAX_TAIL_SECONDS = 12
/** What the filters and the pitch shifter still hold when the line ends. */
const MIN_TAIL_SECONDS = 0.15
/** Late on purpose: the sources of the chain only end while they are still connected, by the clock of the sound. */
const DISPOSE_SECONDS = RELEASE_SECONDS + 0.5

export type LinkedAsset = Pick<Asset, 'type' | 'linked_voice_preset_id' | 'measured_lufs'>

/** The voice of the studio that one playback of a recorded line goes through. */
export interface LinkedVoice {
  input: AudioNode
  /** Seconds of echo after the line. */
  tail: number
  /** Fades what is left of the echo, and calls `onClosed` once nothing sounds, to disconnect what follows. */
  close: (onClosed: () => void) => void
}

let loading: Promise<void> | null = null

/** The voices are only read when a screen shows them, and a line may be fired before that. */
async function loadVoices(): Promise<void> {
  if (useVoicesStore.getState().status === 'ready') return
  loading ??= useVoicesStore.getState().load().finally(() => (loading = null))
  await loading
}

/** Null when the line plays clean: it has no voice, or has one that is gone or cannot be used. */
export async function readLinkedVoice({ type, linked_voice_preset_id: id }: LinkedAsset): Promise<ChainParams | null> {
  if (type !== 'voice' || id === null) return null
  try {
    await loadVoices()
    const data = useVoicesStore.getState().voices.find((voice) => voice.id === id)
    if (!data) return null
    const voice = toVoice(customVoiceId(id), data)
    if (levelOf(voice) === null) await measureVoice(voice)
    return { ...voice.params, level: levelOf(voice) ?? 1 }
  } catch (error) {
    // A clean line is better than none in the middle of a scene
    console.warn('[LinkedVoice]', error)
    return null
  }
}

/** Until the echoes are 60 dB below the line. */
export function tailOf({ reverbAmount, echoDelay, echoFeedback = 0, reverbMix = 0 }: ChainParams): number {
  const repeats = echoFeedback > 0 ? 1 + Math.log(0.001) / Math.log(echoFeedback) : 1
  const echo = reverbAmount > 0 ? echoDelay * repeats : 0
  return Math.min(MAX_TAIL_SECONDS, MIN_TAIL_SECONDS + echo + (reverbMix > 0 ? REVERB_SECONDS : 0))
}

/** Seconds that a sound is still heard after its file ends, in its voice and in its room. */
export const echoOf = (asset: Pick<AssetSound, 'room_mix'>, voice: LinkedVoice | null): number => (voice?.tail ?? 0) + roomTail(asset)

/** Where a sound fades out: at the end of its voice, and before its room. */
export function fadeOutAt(asset: Pick<AssetSound, 'fade_out_ms'>, voice: LinkedVoice | null, endsAt: number): { end: number; fadeOut: number } {
  const tail = voice?.tail ?? 0
  return { end: endsAt + tail, fadeOut: fadeOutOf(asset, tail) }
}

/** Its volume, its fades and its side come after the voice, which would undo them: it brings every line to one level. */
export function openLinkedVoice(params: ChainParams, { measured_lufs }: LinkedAsset, to: AudioNode): LinkedVoice {
  const { ctx } = AudioEngine
  // The chain was made for a microphone, which is much quieter than a file
  const input = new GainNode(ctx, { gain: 10 ** ((MICROPHONE_LUFS - (measured_lufs ?? TYPICAL_LUFS)) / 20) })
  const chain = createVoiceChain(ctx, params)
  input.connect(chain.input)
  chain.output.connect(to)
  let isClosed = false
  return {
    input,
    tail: tailOf(params),
    close(onClosed) {
      if (isClosed) return
      isClosed = true
      chain.close()
      setTimeout(() => {
        input.disconnect()
        onClosed()
      }, DISPOSE_SECONDS * 1000)
    }
  }
}
