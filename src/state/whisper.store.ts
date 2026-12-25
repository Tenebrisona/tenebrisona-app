import { create } from 'zustand'
import { WHISPER_OFF } from '../shared/types/whisper.types'
import type { WhisperCue, WhisperLoss, WhisperRouting, WhisperSeatState, WhisperServerStatus } from '../shared/types/whisper.types'

interface WhisperState {
  status: WhisperServerStatus
  /** All of them reject when the main process refuses. */
  open: (investigationId: number) => Promise<void>
  close: () => Promise<void>
  chooseAddress: (address: string) => Promise<void>
  setRouting: (investigatorId: number, mode: WhisperRouting) => Promise<void>
  renewSeat: (investigatorId: number) => Promise<void>
}

/** The room of private whispers, as the main process tells it. */
export const useWhisperStore = create<WhisperState>((set) => {
  const follow = async (answer: Promise<WhisperServerStatus>) => set({ status: await answer })
  return {
    status: WHISPER_OFF,
    open: (investigationId) => follow(window.api.openWhisperRoom(investigationId)),
    close: () => follow(window.api.closeWhisperRoom()),
    chooseAddress: (address) => follow(window.api.chooseWhisperAddress(address)),
    setRouting: (investigatorId, mode) => follow(window.api.setWhisperRouting(investigatorId, mode)),
    renewSeat: (investigatorId) => follow(window.api.renewWhisperSeat(investigatorId))
  }
})

/** The place of an investigator with a phone connected, or undefined. */
export function connectedSeat({ status }: Pick<WhisperState, 'status'>, investigatorId: number): WhisperSeatState | undefined {
  return status.seats.find((seat) => seat.investigatorId === investigatorId && seat.connectedCount > 0)
}

/** Where a hallucination of this investigator goes now. Without a phone, always to the table. */
export const routingOf = (investigatorId: number): WhisperRouting =>
  connectedSeat(useWhisperStore.getState(), investigatorId)?.routingMode ?? 'table'

/** Resolves to the id of the cue once the phone confirms, or to null: then the table is who must play it. Never rejects. */
export async function sendWhisper(investigatorId: number, cue: WhisperCue): Promise<string | null> {
  try {
    return (await window.api.sendWhisper(investigatorId, cue)).cueId
  } catch (error) {
    console.error('[Whisper]', error)
    return null
  }
}

export function stopWhisper(investigatorId: number, cueId?: string): void {
  window.api.stopWhisper(investigatorId, cueId).catch((error: unknown) => console.error('[Whisper]', error))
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
