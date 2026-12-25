import type { VttBridgeStatus, VttIncomingEvent, VttStateSnapshot } from '../../src/shared/types/vtt.types.js'

export interface VttBridgeOptions {
  /** Checks what came from the network, and throws when it is not an event. */
  parseEvent: (value: unknown) => VttIncomingEvent
  onEvent: (event: VttIncomingEvent) => void
  onStatus: (status: VttBridgeStatus) => void
}

/** The door for virtual tabletops, only on this computer. It opens when `start` is called, and never by itself. */
export interface VttBridge {
  status: () => VttBridgeStatus
  /** Closes the one that was open. Resolves when the port is open or refused, and never rejects. */
  start: (port: number, token: string) => Promise<VttBridgeStatus>
  stop: () => Promise<VttBridgeStatus>
  /** Null refuses the events: there is no session on the screen. */
  publish: (snapshot: VttStateSnapshot | null) => void
}

export function createVttBridge({ onStatus }: VttBridgeOptions): VttBridge {
  let status: VttBridgeStatus = { state: 'off', port: 0, failure: null, clients: [] }
  const become = (next: VttBridgeStatus) => {
    status = next
    onStatus(status)
    return status
  }
  return {
    status: () => status,
    start: async (port) => become({ state: 'failed', port, failure: 'other', clients: [] }),
    stop: async () => become({ ...status, state: 'off', failure: null, clients: [] }),
    publish: () => {}
  }
}
