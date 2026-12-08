import { create } from 'zustand'
import { analyzeAsset } from '../../audio/analysis/analyzeAsset'
import type { AssetAnalysis } from '../../audio/analysis/analyzeAsset'
import { EffectTooLongError } from '../../audio/effect-limit'
import { useAudioStore } from '../../state/audio.store'

export type AnalysisState = { status: 'queued' | 'analyzing' | 'too-long' | 'failed' } | { status: 'done'; result: AssetAnalysis }

interface AnalysisStore {
  /** By asset id, for this run of the app. The doubts are not saved. */
  states: Readonly<Record<number, AnalysisState>>
  /** Analyses one asset at a time, in the background; it goes on when the library closes. */
  enqueue: (id: number) => void
  /** Forgets an asset that was removed or filled in by hand. */
  cancel: (id: number) => void
}

const pending = new Map<number, AbortController>()
let isRunning = false

export const useAnalysisStore = create<AnalysisStore>((set) => {
  const setState = (id: number, state: AnalysisState) => set(({ states }) => ({ states: { ...states, [id]: state } }))

  const run = async (id: number, { signal }: AbortController) => {
    const asset = useAudioStore.getState().assets.find((other) => other.id === id)
    if (!asset) return setState(id, { status: 'failed' })
    setState(id, { status: 'analyzing' })
    try {
      const result = await analyzeAsset(asset, signal)
      signal.throwIfAborted()
      const change = { bpm: result.tempo?.bpm ?? null, key: result.key?.key ?? null, first_sound_ms: result.first_sound_ms }
      await window.api.updateAsset(id, change)
      // What the Keeper wrote meanwhile was saved after this
      if (signal.aborted) return
      useAudioStore.getState().updateAsset(id, change)
      setState(id, { status: 'done', result })
    } catch (cause) {
      if (signal.aborted) return
      const isTooLong = cause instanceof EffectTooLongError
      if (!isTooLong) console.error('[Analysis]', cause)
      setState(id, { status: isTooLong ? 'too-long' : 'failed' })
    }
  }

  const drain = async () => {
    if (isRunning) return
    isRunning = true
    for (let next = first(); next; next = first()) {
      const [id, abort] = next
      await run(id, abort)
      // It may have been cancelled and added again meanwhile
      if (pending.get(id) === abort) pending.delete(id)
    }
    isRunning = false
  }

  return {
    states: {},
    enqueue: (id) => {
      if (pending.has(id)) return
      pending.set(id, new AbortController())
      setState(id, { status: 'queued' })
      void drain()
    },
    cancel: (id) => {
      pending.get(id)?.abort()
      pending.delete(id)
      set(({ states }) => ({ states: Object.fromEntries(Object.entries(states).filter(([other]) => Number(other) !== id)) }))
    }
  }
})

function first(): [number, AbortController] | undefined {
  return pending.entries().next().value
}
