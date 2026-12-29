import type { Investigation } from '../../shared/types/investigation.types'
import { useChaseStore } from '../../state/chase.store'
import { openInvestigators } from '../../state/investigators.store'
import { useMythosStore } from '../../state/mythos.store'
import { useInvestigationStore } from './investigation.store'

/**
 * Opens an investigation when no session is on the screen. Resolves to false, and changes nothing, while an
 * investigator is not saved: reading the database again would lose the change.
 */
export async function openInvestigation(investigation: Investigation): Promise<boolean> {
  if (!(await openInvestigators(investigation.id))) return false
  useMythosStore.getState().dispatch({ type: 'reset' })
  useChaseStore.getState().dispatch({ type: 'reset' })
  useInvestigationStore.getState().setActive(investigation)
  return true
}
