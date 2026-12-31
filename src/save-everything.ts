import { useNotesStore } from './features/investigations/notes.store'
import { useSessionLogStore } from './features/investigations/session-log.store'
import { changeSessionMode } from './features/session/session-mode'
import { flushInvestigators } from './state/investigators.store'
import { useVoicesStore } from './state/voices.store'

/** Before the window closes. Resolves to false if something could not be saved. */
export async function saveEverything(): Promise<boolean> {
  changeSessionMode('prep')
  return saveChanges()
}

/** What is only in memory. The session goes on. */
export async function saveChanges(): Promise<boolean> {
  const results = await Promise.all([
    useSessionLogStore.getState().flush(),
    flushInvestigators(),
    useNotesStore.getState().flush(),
    useVoicesStore.getState().flush().then(() => !useVoicesStore.getState().hasSaveError)
  ])
  return results.every(Boolean)
}
