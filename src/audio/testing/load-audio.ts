import { vi } from 'vitest'
import { FakeAudioContext, FakeSinkElement, FakeSinks, WEB_AUDIO_GLOBALS, cutoffBetween, levelBetween, pathsBetween } from './fake-audio-context'
import type { FakeNode, FakeSource } from './fake-audio-context'
import type { BusName } from '../AudioEngine'

/** The buses, and the way of the live microphone. */
export type InputName = BusName | 'liveVoiceInput'

const STEP_SECONDS = 0.025

/**
 * Replaces the browser's audio and imports the engine again, because it and the
 * controllers are singletons. Import the module under test after this, with
 * `await import()`. Undo with `unloadAudio`.
 */
export async function loadAudio() {
  vi.useFakeTimers()
  vi.resetModules()
  FakeAudioContext.created = 0
  for (const [name, value] of Object.entries(WEB_AUDIO_GLOBALS)) vi.stubGlobal(name, value)
  FakeSinkElement.sinks = new FakeSinks()
  FakeSinkElement.created = []
  vi.stubGlobal('Audio', FakeSinkElement)

  const { AudioEngine } = await import('../AudioEngine')
  const ctx = AudioEngine.ctx as unknown as FakeAudioContext
  const bus = { ...AudioEngine.bus, liveVoiceInput: AudioEngine.liveVoiceInput } as unknown as Record<InputName | 'masterOutput', FakeNode>
  await import('../RecordedVoice')
  await import('../Submix')
  // The silent sources that keep the effects awake
  const engineSources = new Set(ctx.sources)

  return {
    AudioEngine,
    ctx,
    bus,
    /** Moves the audio clock and the timers together. */
    advance(seconds: number): void {
      const end = ctx.currentTime + seconds
      while (ctx.currentTime < end - 1e-9) {
        const step = Math.min(STEP_SECONDS, end - ctx.currentTime)
        ctx.advance(step)
        vi.advanceTimersByTime(step * 1000)
      }
    },
    /** How much of a bus reaches the general volume: 1 is untouched. */
    level: (name: BusName) => Number(levelBetween(bus[name], bus.masterOutput).toFixed(6)),
    cutoff: (name: BusName) => cutoffBetween(bus[name], bus.masterOutput),
    /** Sources not ended yet that are connected, by any way, to this bus. */
    playingOn: (name: InputName): FakeSource[] =>
      [...ctx.sources].filter((source) => !engineSources.has(source) && pathsBetween(source, bus[name]).length > 0)
  }
}

export type LoadedAudio = Awaited<ReturnType<typeof loadAudio>>

export function unloadAudio(): void {
  vi.useRealTimers()
  vi.unstubAllGlobals()
}

/** Lets promises that are already resolved run what waits for them. */
export async function settle(): Promise<void> {
  for (let i = 0; i < 50; i++) await Promise.resolve()
}
