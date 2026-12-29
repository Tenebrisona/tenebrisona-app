import type { Investigation } from '../../shared/types/investigation.types'
import type { VttLobby } from '../../shared/types/vtt.types'
import { useInvestigationStore } from '../investigations/investigation.store'

export interface LobbyOptions {
  publish: typeof window.api.publishVttLobby
  onEvent: typeof window.api.onVttEvent
  /** Shows this investigation, after closing any other. */
  open: (investigation: Investigation) => Promise<void>
}

const toLobby = ({ investigations, activeInvestigation }: ReturnType<typeof useInvestigationStore.getState>): VttLobby => ({
  activeInvestigation: activeInvestigation && { id: activeInvestigation.id, title: activeInvestigation.title },
  investigations: investigations.filter(({ archived }) => archived === 0).map(({ id, title, type }) => ({ id, title, type }))
})

/** Tells the tabletop which investigations there are, and opens the one that it asks for. Call it once the list was read. */
export function followLobby({ publish, onEvent, open }: LobbyOptions): () => void {
  let shown = ''
  const send = () => {
    const lobby = toLobby(useInvestigationStore.getState())
    const next = JSON.stringify(lobby)
    if (next === shown) return
    shown = next
    publish(lobby).catch((error: unknown) => console.error('[VTT]', error))
  }
  send()
  // One at a time: two clicks in a row end in the last one
  let queue: Promise<void> = Promise.resolve()
  const unsubscribe = [
    useInvestigationStore.subscribe(send),
    onEvent((event) => {
      if (event.type !== 'investigation.open') return
      queue = queue.then(async () => {
        const wanted = useInvestigationStore.getState().investigations.find(({ id }) => id === event.id)
        if (wanted) await open(wanted)
      }).catch((error: unknown) => console.error('[VTT] could not open the investigation', error))
    })
  ]
  return () => unsubscribe.forEach((stop) => stop())
}
