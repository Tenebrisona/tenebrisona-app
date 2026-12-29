import { AssetPlayer } from './AssetPlayer'
import { AudioEngine } from './AudioEngine'
import { NativeSounds } from './NativeSounds'
import { RecordSkips } from './RecordSkips'
import { slotOf } from './native-sound-slots'
import { startOldRecord } from './sounds'
import type { SoundHandle } from './sounds'
import type { NativeSoundId } from '../shared/native-sounds'
import type { ChaseStyle } from '../shared/types/chase.types'

const STOP_SECONDS = 0.3
/** For the synthesizers that need to know when to end. */
const PREVIEW_SECONDS = 10

/**
 * NativeSoundPreview — lets the Keeper hear one slot at a time, in its own bus and
 * under the limiter, as it will sound in the session. It starts nothing else of the
 * session: the music does not go down, and no level changes.
 */
class NativeSoundPreviewClass {
  private static instance: NativeSoundPreviewClass
  private current: { id: NativeSoundId; sound: SoundHandle } | null = null
  private turn = 0
  private readonly listeners = new Set<() => void>()

  private constructor() {
    AssetPlayer.onStopAll(() => this.stop())
  }

  static getInstance(): NativeSoundPreviewClass {
    if (!NativeSoundPreviewClass.instance) {
      NativeSoundPreviewClass.instance = new NativeSoundPreviewClass()
    }
    return NativeSoundPreviewClass.instance
  }

  subscribe = (listener: () => void): (() => void) => {
    this.listeners.add(listener)
    return () => this.listeners.delete(listener)
  }

  getPlaying = (): NativeSoundId | null => this.current?.id ?? null

  /** With a terrain, as in the middle of a chase there. */
  async play(id: NativeSoundId, style?: ChaseStyle): Promise<void> {
    this.stop()
    const turn = this.turn
    await AudioEngine.resume()
    if (turn !== this.turn) return
    // The file may have been repaired since the last try
    NativeSounds.retry(id)
    const to = AudioEngine.bus[slotOf(id).bus]
    this.current = {
      id,
      sound: id === 'sanity.vinyl_glitch' ? startScratchedRecord(to) : NativeSounds.start(id, to, {
        seconds: PREVIEW_SECONDS,
        evenIfOff: true,
        ...(style && { chase: { style, pace: 0.5 } }),
        onEnded: () => {
          if (turn === this.turn) this.set(null)
        }
      })
    }
    this.notify()
  }

  stop(): void {
    this.turn++
    if (!this.current) return
    this.current.sound.stop(STOP_SECONDS)
    this.set(null)
  }

  private set(current: null): void {
    this.current = current
    this.notify()
  }

  private notify(): void {
    this.listeners.forEach((listener) => listener())
  }
}

/** The effect needs a music, and there may be none playing. */
function startScratchedRecord(to: AudioNode): SoundHandle {
  const skips = new RecordSkips(AudioEngine.ctx)
  const record = startOldRecord(AudioEngine.ctx, skips.input)
  skips.output.connect(to)
  skips.start(true)
  return {
    stop(fadeSeconds = STOP_SECONDS) {
      record.stop(fadeSeconds)
      skips.stop()
      setTimeout(() => skips.output.disconnect(), fadeSeconds * 1000 + 500)
    }
  }
}

export const NativeSoundPreview = NativeSoundPreviewClass.getInstance()
