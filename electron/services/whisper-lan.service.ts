import type { WhisperCue, WhisperLoss, WhisperReceipt, WhisperRouting, WhisperServerStatus } from '../../src/shared/types/whisper.types.js'
import { WHISPER_OFF } from '../../src/shared/types/whisper.types.js'

/** What a phone needs to play a file as the app does. */
export interface WhisperSound {
  filePath: string
  startMs: number
  /** Null for the end of the file. */
  endMs: number | null
  volume: number
}

export interface WhisperLanOptions {
  /** Read again at each change, so that a new name or a new investigator is there. */
  readInvestigators: (investigationId: number) => { id: number; character_name: string }[]
  /** Null when the sound is not in the library, or is not one that may be whispered. */
  findSound: (assetId: number) => WhisperSound | null
  defaultRouting: () => WhisperRouting
  onStatus: (status: WhisperServerStatus) => void
  onLost: (loss: WhisperLoss) => void
}

/** The room of private whispers, on the local network. It opens when `open` is called, and never by itself. */
export interface WhisperLan {
  status: () => WhisperServerStatus
  /** With port 0, any free one. Resolves when it is open or refused, and never rejects. */
  open: (investigationId: number, port: number) => Promise<WhisperServerStatus>
  close: () => Promise<WhisperServerStatus>
  chooseAddress: (address: string) => WhisperServerStatus
  setRouting: (investigatorId: number, mode: WhisperRouting) => WhisperServerStatus
  renewSeat: (investigatorId: number) => WhisperServerStatus
  /** After an investigator is created, renamed or deleted. Who left loses the link. */
  syncSeats: () => void
  send: (investigatorId: number, cue: WhisperCue) => Promise<WhisperReceipt>
  stop: (investigatorId: number, cueId?: string) => void
}

export function createWhisperLan({ onStatus }: WhisperLanOptions): WhisperLan {
  let status = WHISPER_OFF
  const become = (next: WhisperServerStatus) => {
    status = next
    onStatus(status)
    return status
  }
  return {
    status: () => status,
    open: async () => become({ ...WHISPER_OFF, state: 'failed', failure: 'other' }),
    close: async () => become(WHISPER_OFF),
    chooseAddress: () => status,
    setRouting: () => status,
    renewSeat: () => status,
    syncSeats: () => {},
    send: async () => ({ cueId: null }),
    stop: () => {}
  }
}
