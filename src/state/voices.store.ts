import { create } from 'zustand'
import { QUICK_KNOBS, VOICE_PARAM_IDS, VOICE_PARAM_RANGES } from '../shared/voice-presets'
import type { CustomVoiceData, CustomVoicePreset } from '../shared/voice-presets'
import type { VoiceImportResult } from '../shared/types/ipc'

/** After the last step of a slider. */
const SAVE_DELAY_MS = 400

interface VoicesState {
  status: 'loading' | 'ready' | 'error'
  /** The voices that the Keeper created, oldest first. */
  voices: CustomVoicePreset[]
  /** Saved with values that this version cannot play. They can only be deleted. */
  broken: CustomVoicePreset[]
  /** The last changes are in use, but not in the database. */
  hasSaveError: boolean

  load: () => Promise<void>
  /** Rejects if it cannot be saved. */
  add: (data: CustomVoiceData) => Promise<CustomVoicePreset>
  /** As it is now. Returns the path, or null if the Keeper gave up. Rejects if it cannot be saved. */
  exportVoice: (id: number) => Promise<string | null>
  importVoice: () => Promise<VoiceImportResult>
  /** Heard at once, and saved after a moment. */
  change: (id: number, change: Partial<CustomVoiceData>) => void
  /** Saves now what waits, also what failed before. */
  flush: () => Promise<void>
  /** Rejects if it cannot be deleted. */
  remove: (id: number) => Promise<void>
}

/** The database may come from another version of the app, or be damaged. */
export function isUsableVoice(data: CustomVoiceData): boolean {
  const { quick_knobs: knobs } = data
  return VOICE_PARAM_IDS.every((id) => Number.isFinite(data[id]) && data[id] >= VOICE_PARAM_RANGES[id].min && data[id] <= VOICE_PARAM_RANGES[id].max) &&
    Array.isArray(knobs) && knobs.length >= QUICK_KNOBS.min && knobs.length <= QUICK_KNOBS.max &&
    knobs.every((id) => VOICE_PARAM_IDS.includes(id))
}

export const useVoicesStore = create<VoicesState>((set, get) => {
  /** What is not in the database yet, by voice. */
  const pending = new Map<number, Partial<CustomVoiceData>>()
  let timer: ReturnType<typeof setTimeout> | undefined
  /** One save at a time, so that an old value never arrives after a new one. */
  let saving = Promise.resolve()

  const save = async () => {
    let failed = false
    for (const [id, change] of [...pending]) {
      pending.delete(id)
      try {
        await window.api.updateVoicePreset(id, change)
      } catch (error) {
        console.error('Could not save the voice', error)
        // It may have been deleted meanwhile. What changed since then wins over what failed
        if (get().voices.some((voice) => voice.id === id)) {
          pending.set(id, { ...change, ...pending.get(id) })
          failed = true
        }
      }
    }
    if (get().hasSaveError !== failed) set({ hasSaveError: failed })
  }

  const flush = () => {
    clearTimeout(timer)
    saving = saving.then(save)
    return saving
  }

  return {
    status: 'loading',
    voices: [],
    broken: [],
    hasSaveError: false,

    load: async () => {
      try {
        await flush()
        const all = await window.api.getVoicePresets()
        // Changed while they were being read, or not saved
        const current = all.map((voice) => ({ ...voice, ...pending.get(voice.id) }))
        set({
          status: 'ready',
          voices: current.filter(isUsableVoice),
          broken: current.filter((voice) => !isUsableVoice(voice))
        })
      } catch (error) {
        console.error('Could not load the voices', error)
        set({ status: 'error' })
      }
    },

    add: async (data) => {
      const voice = await window.api.createVoicePreset(data)
      set((state) => ({ voices: [...state.voices, voice] }))
      return voice
    },

    exportVoice: async (id) => {
      // The file is made from the database
      await flush()
      if (pending.has(id)) throw new Error('The last changes of the voice are not saved')
      return window.api.exportVoicePreset(id)
    },

    importVoice: async () => {
      const result = await window.api.importVoicePreset()
      if (result.status === 'imported') set((state) => ({ voices: [...state.voices, result.voice] }))
      return result
    },

    change: (id, change) => {
      if (!get().voices.some((voice) => voice.id === id)) return
      set((state) => ({ voices: state.voices.map((voice) => (voice.id === id ? { ...voice, ...change } : voice)) }))
      pending.set(id, { ...pending.get(id), ...change })
      clearTimeout(timer)
      timer = setTimeout(() => void flush(), SAVE_DELAY_MS)
    },

    flush,

    remove: async (id) => {
      const waiting = pending.get(id)
      pending.delete(id)
      await saving
      try {
        await window.api.deleteVoicePreset(id)
      } catch (error) {
        if (waiting) pending.set(id, { ...waiting, ...pending.get(id) })
        throw error
      }
      pending.delete(id)
      set((state) => ({
        voices: state.voices.filter((voice) => voice.id !== id),
        broken: state.broken.filter((voice) => voice.id !== id)
      }))
    }
  }
})
