import { create } from 'zustand'
import { DEFAULT_SETTINGS } from '../shared/types/settings.types'
import { WHISPER_OFF } from '../shared/types/whisper.types'
import type {
  WhisperCue, WhisperLoss, WhisperOnlineState, WhisperReceipt, WhisperRouting, WhisperSeatState, WhisperServerStatus
} from '../shared/types/whisper.types'

interface WhisperState {
  status: WhisperServerStatus
  /** Whether the players change their own investigators in their phones. */
  canPlayersEdit: boolean
  /** All of them reject when the main process refuses. */
  open: (investigationId: number) => Promise<void>
  close: () => Promise<void>
  chooseAddress: (address: string) => Promise<void>
  setRouting: (investigatorId: number, mode: WhisperRouting) => Promise<void>
  renewSeat: (investigatorId: number) => Promise<void>
  /** It counts at once, and stays in use even if it cannot be saved. */
  setPlayersEdit: (canEdit: boolean) => Promise<void>
}

/** The room of private whispers and the players that listen by the virtual tabletop, as the main process tells them. */
export const useWhisperStore = create<WhisperState>((set) => {
  const follow = async (answer: Promise<WhisperServerStatus>) => set({ status: await answer })
  return {
    status: WHISPER_OFF,
    canPlayersEdit: DEFAULT_SETTINGS.whisperPlayersEdit,
    open: (investigationId) => follow(window.api.openWhisperRoom(investigationId)),
    close: () => follow(window.api.closeWhisperRoom()),
    chooseAddress: (address) => follow(window.api.chooseWhisperAddress(address)),
    setRouting: (investigatorId, mode) => follow(window.api.setWhisperRouting(investigatorId, mode)),
    renewSeat: (investigatorId) => follow(window.api.renewWhisperSeat(investigatorId)),
    setPlayersEdit: async (canPlayersEdit) => {
      set({ canPlayersEdit })
      await window.api.updateSettings({ whisperPlayersEdit: canPlayersEdit })
    }
  }
})

/** The place of an investigator with a phone connected, or undefined. */
export function connectedSeat({ status }: Pick<WhisperState, 'status'>, investigatorId: number): WhisperSeatState | undefined {
  return status.seats.find((seat) => seat.investigatorId === investigatorId && seat.connectedCount > 0)
}

/** Who can whisper to this investigator now: their phone or, without one, the browser of their virtual tabletop. */
export const listenerOf = (state: Pick<WhisperState, 'status'>, investigatorId: number): WhisperSeatState | WhisperOnlineState | undefined =>
  connectedSeat(state, investigatorId) ?? state.status.online.find((listener) => listener.investigatorId === investigatorId)

/** Whether any phone or browser plays something, whoever sent it. */
export const isWhisperPlaying = ({ status }: Pick<WhisperState, 'status'>): boolean =>
  [...status.seats, ...status.online].some(({ isPlaying }) => isPlaying)

/** Where a hallucination of this investigator goes now. Without anybody listening, always to the table. */
export const routingOf = (investigatorId: number): WhisperRouting =>
  listenerOf(useWhisperStore.getState(), investigatorId)?.routingMode ?? 'table'

/** Resolves once the phone, or the browser of the player, confirms. Without a cue, the table is who must play it, unless it was stopped. Never rejects. */
export async function sendWhisper(investigatorId: number, cue: WhisperCue): Promise<WhisperReceipt> {
  try {
    return await window.api.sendWhisper(investigatorId, cue)
  } catch (error) {
    console.error('[Whisper]', error)
    return { cueId: null }
  }
}

export function stopWhisper(investigatorId: number, cueId?: string): void {
  window.api.stopWhisper(investigatorId, cueId).catch((error: unknown) => console.error('[Whisper]', error))
}

/** In every phone and browser, whoever sent it. */
export function stopEveryWhisper(): void {
  const { seats, online } = useWhisperStore.getState().status
  const listening = [...seats.filter(({ connectedCount }) => connectedCount > 0), ...online]
  for (const id of new Set(listening.map(({ investigatorId }) => investigatorId))) stopWhisper(id)
}

/** The links die with the session: without its investigation open, there is no button to close the room. */
export function leaveWhisperRoom(): void {
  if (useWhisperStore.getState().status.state === 'off') return
  useWhisperStore.getState().close().catch((error: unknown) => console.error('[Whisper]', error))
}

const lossListeners = new Set<(loss: WhisperLoss) => void>()

/** A confirmed cue that went silent before its end: the phone left, or could not play the file. */
export function onWhisperLost(listener: (loss: WhisperLoss) => void): () => void {
  lossListeners.add(listener)
  return () => lossListeners.delete(listener)
}

/** Call it once, with the app. */
export function followWhispers(): () => void {
  window.api.getWhisperStatus().then((status) => useWhisperStore.setState({ status }), (error: unknown) => console.error('[Whisper]', error))
  const unsubscribe = [
    window.api.onWhisperStatus((status) => useWhisperStore.setState({ status })),
    window.api.onWhisperLost((loss) => lossListeners.forEach((listener) => listener(loss)))
  ]
  return () => unsubscribe.forEach((stop) => stop())
}
