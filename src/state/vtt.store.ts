import { create } from 'zustand'
import { DEFAULT_SETTINGS } from '../shared/types/settings.types'
import type { VttBridgeChange, VttBridgeStatus, VttPartyMember } from '../shared/types/vtt.types'

interface VttState {
  status: VttBridgeStatus
  autoCombatMythos: boolean
  autoChase: boolean
  /** The characters that the tabletop last told, while it is connected. */
  party: readonly VttPartyMember[]
  load: () => Promise<void>
  /** Rejects when it could not be saved. A port in use is in the status, and does not reject. */
  configure: (change: VttBridgeChange) => Promise<void>
  /** Disconnects the tabletops, and leaves the new token in the clipboard. */
  rotateToken: () => Promise<void>
}

/** The bridge with the virtual tabletop, as the main process tells it. */
export const useVttStore = create<VttState>((set) => ({
  status: { state: 'off', port: DEFAULT_SETTINGS.vttBridgePort, failure: null, clients: [], hasOutdatedModule: false },
  autoCombatMythos: DEFAULT_SETTINGS.vttAutoCombatMythos,
  autoChase: DEFAULT_SETTINGS.vttAutoChase,
  party: [],

  load: async () => {
    try {
      const [status, { vttAutoCombatMythos, vttAutoChase }] = await Promise.all([window.api.getVttStatus(), window.api.getSettings()])
      set({ status, autoCombatMythos: vttAutoCombatMythos, autoChase: vttAutoChase })
    } catch (error) {
      console.error('Could not read the bridge', error)
    }
  },

  configure: async (change) => {
    set({ status: await window.api.configureVtt(change) })
    if (change.autoCombatMythos !== undefined) set({ autoCombatMythos: change.autoCombatMythos })
    if (change.autoChase !== undefined) set({ autoChase: change.autoChase })
  },

  rotateToken: async () => set({ status: await window.api.rotateVttToken() })
}))

/** Call it once, with the app. */
export function followVtt(): () => void {
  void useVttStore.getState().load()
  return window.api.onVttStatus((status) => useVttStore.setState({ status, ...(status.state !== 'connected' && { party: [] }) }))
}
