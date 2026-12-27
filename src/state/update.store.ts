import { create } from 'zustand'
import type { UpdateState } from '../shared/types/ipc'

interface UpdateStore {
  update: UpdateState
  /** Follows the main process, which also looks by itself when the app opens. Returns how to stop. */
  follow: () => () => void
}

export const useUpdateStore = create<UpdateStore>((set) => ({
  update: { status: 'idle' },
  follow: () => {
    let hasNews = false
    const stop = window.api.onUpdateState((update) => {
      hasNews = true
      set({ update })
    })
    window.api.getUpdateState().then(
      // What arrived in the meantime is newer
      (update) => { if (!hasNews) set({ update }) },
      (cause: unknown) => console.error('[Update]', cause)
    )
    return stop
  }
}))
